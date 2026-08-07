import type { InterpretedContradiction } from "@/features/reasoning-engine/types";
import type { ReasoningConclusion, ReasoningHypothesis } from "@/features/reasoning-engine/types";

/**
 * Alternative Explanation Engine (Phase 4A.2). Partitions
 * `hypothesis-comparison.ts`'s output into the four buckets a
 * `ReasoningResult` exposes — never re-scores or re-classifies a
 * `ReasoningHypothesis`, only sorts it into a bucket by the `status`
 * `compareHypotheses()` already assigned.
 *
 * `primaryConclusion` is chosen ONLY from `status === "SUPPORTED"` — never
 * from `PLAUSIBLE`/`COMPETING` — matching this feature's "never force a
 * primary conclusion when evidence doesn't clearly justify it" rule.
 * Because `compareHypotheses()`'s own COMPETING relabeling already collapses
 * 2+ promotable hypotheses down to COMPETING, at most one hypothesis should
 * ever carry `SUPPORTED` here; the tie-break below is defensive, not the
 * primary mechanism preventing a forced winner.
 */
export type AlternativeExplanations = {
  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  rejectedConclusions: ReasoningConclusion[];
  unresolvedQuestions: string[];
};

function contradictionIdsFor(
  hypothesisId: string,
  interpreted: InterpretedContradiction[],
): string[] {
  return interpreted
    .filter((contradiction) => contradiction.involvedHypothesisIds.includes(hypothesisId))
    .map((contradiction) => contradiction.contradictionId)
    .sort();
}

function toConclusion(
  hypothesis: ReasoningHypothesis,
  interpreted: InterpretedContradiction[],
): ReasoningConclusion {
  return {
    hypothesisId: hypothesis.hypothesisId,
    category: hypothesis.category,
    statement: hypothesis.statement,
    causalLanguageTier: hypothesis.causalLanguageTier,
    status: hypothesis.status,
    evidenceIds: [...hypothesis.supportingEvidenceIds],
    contradictionIds: contradictionIdsFor(hypothesis.hypothesisId, interpreted),
  };
}

/** Highest `researchConfidence`, `hypothesisId` as a deterministic tie-break — never array order, never "first seen." */
function pickPrimary(supported: ReasoningHypothesis[]): ReasoningHypothesis | null {
  if (supported.length === 0) return null;
  return supported.reduce((best, candidate) => {
    if (candidate.researchConfidence > best.researchConfidence) return candidate;
    if (candidate.researchConfidence < best.researchConfidence) return best;
    return candidate.hypothesisId < best.hypothesisId ? candidate : best;
  });
}

/**
 * Never mutates `hypotheses`, `interpretedContradictions`, or
 * `requestUnresolvedQuestions` — every output array/object is freshly
 * constructed. Preserves every real `evidenceIds`/`contradictionIds` trail;
 * a rejected or competing explanation is kept, never deleted.
 */
export function partitionHypotheses(
  hypotheses: ReasoningHypothesis[],
  interpretedContradictions: InterpretedContradiction[],
  requestUnresolvedQuestions: string[],
): AlternativeExplanations {
  const primaryHypothesis = pickPrimary(hypotheses.filter((h) => h.status === "SUPPORTED"));

  const alternativeConclusions = hypotheses
    .filter((h) => h.status === "COMPETING" || h.status === "PLAUSIBLE" || h.status === "WEAK")
    .map((h) => toConclusion(h, interpretedContradictions));

  const rejectedConclusions = hypotheses
    .filter((h) => h.status === "REJECTED")
    .map((h) => toConclusion(h, interpretedContradictions));

  const unresolvedFromHypotheses = hypotheses
    .filter((h) => h.status === "UNRESOLVED")
    .map((h) => h.statement);

  const unresolvedQuestions = Array.from(
    new Set([...requestUnresolvedQuestions, ...unresolvedFromHypotheses]),
  );

  return {
    primaryConclusion: primaryHypothesis
      ? toConclusion(primaryHypothesis, interpretedContradictions)
      : null,
    alternativeConclusions,
    rejectedConclusions,
    unresolvedQuestions,
  };
}
