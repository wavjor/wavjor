import { clamp } from "@/features/intelligence-engine/scoring";
import type { EvaluatorId, IntelligenceSignal, IntelligenceStory } from "@/features/intelligence-engine/types";
import type {
  BrainFinding,
  CompoundFinding,
  ConflictFinding,
  RankedFinding,
  RankedFindingKind,
} from "@/features/intelligence-engine/brain/types";

/** Section 10 — "maximum primary output count." Anything ranked below this, after sorting, is marked `suppressed` too (reusing the same flag absorption uses — both mean "not part of the primary display set"), never deleted. */
const MAX_PRIMARY_FINDINGS = 5;

/** A compound/conflict finding represents strictly more evidence than any single constituent story — a small, fixed bonus (not re-derived scoring) reflects that without touching `scoring.ts`'s own formula. */
const COMPOUND_IMPORTANCE_BONUS = 8;
const CONFLICT_IMPORTANCE_BONUS = 5;

/** Fixed, declared (not computed) tie-break order — conflicts first (a real contradiction is always worth surfacing), then compounds, then plain stories. */
const KIND_ORDER: Record<RankedFindingKind, number> = { conflict: 0, compound: 1, story: 2 };

export type ImportanceInput = {
  stories: IntelligenceStory[];
  compoundFindings: CompoundFinding[];
  conflictFindings: ConflictFinding[];
  /**
   * Full active-signal list, used ONLY to resolve a story signal's own
   * evaluator/entity for the narrow redundant-evaluator absorption path
   * below (`isCoveredByRedundancy`) — optional, defaults to `[]`, so any
   * caller that only needs the plain full-subset absorption rule (every
   * existing test in this file) is completely unaffected.
   */
  signals?: IntelligenceSignal[];
};

function signalIdSet(finding: BrainFinding): Set<string> {
  return new Set(finding.signalIds);
}

function entitiesMatch(
  a: IntelligenceSignal["entity"],
  b: IntelligenceSignal["entity"],
): boolean {
  return a.type === b.type && a.symbol === b.symbol && a.label === b.label;
}

/**
 * Evaluators whose signal is a restatement of another evaluator's for the
 * SAME entity — not independent evidence. `portfolio-health`'s score is
 * literally `40 + (1-HHI)*60` while `diversification`'s index is
 * `(1-HHI)*100` (see `lib/portfolio-metrics.ts`'s `computePortfolioMetrics`)
 * — the same underlying number computed by two evaluators. Used ONLY to
 * widen what counts as "covered" once a compound finding already has a real
 * constituent for the redundant-of evaluator on the same entity — never used
 * to change which evaluators trigger a compound finding in the first place
 * (`relationship-rules/compounding-portfolio-risk.ts` is untouched).
 *
 * Root cause this closes: `story-engine.ts` groups `portfolio-health` and
 * `diversification` into ONE story purely because they share entity
 * `{type:"portfolio", label:"Portfolio"}` — Story Engine has no concept of
 * "these two evaluators restate each other." When the compounding-risk rule
 * fires using `diversification` (but never `portfolio-health`, which isn't
 * one of its four trigger evaluators — see `COMPOUNDING_RISK_RULE_EVALUATORS`),
 * the merged story's signal set could never be a full subset of the
 * compound's constituents, so it always survived unsuppressed next to a
 * compound finding that already said the same thing.
 */
const REDUNDANT_EVALUATOR_OF: Partial<Record<EvaluatorId, EvaluatorId>> = {
  "portfolio-health": "diversification",
};

/**
 * True when `signal` isn't itself a constituent of `candidateSignals`, but
 * is a known restatement (same entity, `REDUNDANT_EVALUATOR_OF`-mapped
 * evaluator) of one that is. Deliberately does NOT use general
 * same-entity-plus-any-overlap logic — that would also absorb a genuinely
 * distinct signal (e.g. Historical Volatility riding alongside Single
 * Position Risk in a same-entity story) that just happens to share a story
 * with a real constituent, which is exactly the "don't suppress genuinely
 * distinct insights" failure mode this must avoid.
 */
function isCoveredByRedundancy(
  signal: IntelligenceSignal,
  candidateSignals: IntelligenceSignal[],
): boolean {
  const redundantOf = REDUNDANT_EVALUATOR_OF[signal.evaluator];
  if (!redundantOf) return false;
  return candidateSignals.some(
    (candidateSignal) =>
      candidateSignal.evaluator === redundantOf && entitiesMatch(signal.entity, candidateSignal.entity),
  );
}

/**
 * The Importance Engine (accepted Phase 1 architecture, section 10). A
 * second-pass ranking layer over Stories + Compound + Conflict findings —
 * never recalculates or overwrites any individual `IntelligenceSignal`'s own
 * V1 priority (`scoring.ts` remains untouched and is the sole source of
 * per-signal truth). Pure, synchronous, deterministic.
 */
export function runImportanceEngine(input: ImportanceInput): RankedFinding[] {
  const conflictEntries: RankedFinding[] = input.conflictFindings.map((finding) => ({
    id: finding.id,
    kind: "conflict",
    finding,
    importance: Math.round(clamp(finding.priority + CONFLICT_IMPORTANCE_BONUS)),
    suppressed: false,
  }));

  const compoundEntries: RankedFinding[] = input.compoundFindings.map((finding) => ({
    id: finding.id,
    kind: "compound",
    finding,
    importance: Math.round(clamp(finding.priority + COMPOUND_IMPORTANCE_BONUS)),
    suppressed: false,
  }));

  const storyEntries: RankedFinding[] = input.stories.map((story) => ({
    id: story.id,
    kind: "story",
    finding: story,
    importance: story.priority,
    suppressed: false,
  }));

  const higherOrder = [...conflictEntries, ...compoundEntries];
  const signalById = new Map((input.signals ?? []).map((signal) => [signal.id, signal]));

  // Absorption: a plain story is suppressed only when EVERY one of its
  // signalIds is "covered" by some higher-order finding that outranks it —
  // a compound/conflict finding "fully represents" it, per section 10's own
  // wording. A signal counts as covered when it's directly one of the
  // candidate's own constituents (the original, still-primary rule), OR
  // when it's a known redundant restatement of a signal that IS a
  // constituent (`isCoveredByRedundancy` — see its doc comment for why this
  // stays narrow). Partial overlap with no redundancy relationship never
  // suppresses.
  for (const storyEntry of storyEntries) {
    const story = storyEntry.finding as IntelligenceStory;
    const storySignalIds = story.signalIds;
    const absorbedBy = higherOrder.find((candidate) => {
      if (storySignalIds.length === 0 || candidate.importance < storyEntry.importance) return false;

      const candidateFinding = candidate.finding as BrainFinding;
      const candidateIds = signalIdSet(candidateFinding);
      const candidateSignals = candidateFinding.signalIds
        .map((id) => signalById.get(id))
        .filter((signal): signal is IntelligenceSignal => Boolean(signal));

      return storySignalIds.every((id) => {
        if (candidateIds.has(id)) return true;
        const signal = signalById.get(id);
        return signal ? isCoveredByRedundancy(signal, candidateSignals) : false;
      });
    });
    if (absorbedBy) storyEntry.suppressed = true;
  }

  const all = [...conflictEntries, ...compoundEntries, ...storyEntries];

  // Deterministic sort: importance desc -> declared kind order -> confidence desc -> id asc (final, reproducible tie-break).
  all.sort((a, b) => {
    if (b.importance !== a.importance) return b.importance - a.importance;
    if (KIND_ORDER[a.kind] !== KIND_ORDER[b.kind]) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (b.finding.confidence !== a.finding.confidence)
      return b.finding.confidence - a.finding.confidence;
    return a.id.localeCompare(b.id);
  });

  // Maximum primary output count — anything beyond the cap (among the
  // not-yet-suppressed entries) is marked suppressed too, never deleted.
  let primaryCount = 0;
  for (const entry of all) {
    if (entry.suppressed) continue;
    primaryCount += 1;
    if (primaryCount > MAX_PRIMARY_FINDINGS) entry.suppressed = true;
  }

  return all;
}
