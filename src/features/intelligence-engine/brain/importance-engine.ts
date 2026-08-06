import { clamp } from "@/features/intelligence-engine/scoring";
import type { IntelligenceStory } from "@/features/intelligence-engine/types";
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
};

function signalIdSet(finding: BrainFinding): Set<string> {
  return new Set(finding.signalIds);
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

  // Absorption: a plain story is suppressed only when ALL of its signalIds
  // are a subset of some higher-order finding's signalIds AND that finding
  // outranks it — a compound/conflict finding "fully represents" it, per
  // section 10's own wording. Partial overlap never suppresses.
  for (const storyEntry of storyEntries) {
    const story = storyEntry.finding as IntelligenceStory;
    const storySignalIds = story.signalIds;
    const absorbedBy = higherOrder.find((candidate) => {
      const candidateIds = signalIdSet(candidate.finding as BrainFinding);
      return (
        storySignalIds.length > 0 &&
        storySignalIds.every((id) => candidateIds.has(id)) &&
        candidate.importance >= storyEntry.importance
      );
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
