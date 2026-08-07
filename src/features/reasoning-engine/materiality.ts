import type {
  ReasoningConclusion,
  ReasoningFindingSummary,
  ReasoningHypothesis,
} from "@/features/reasoning-engine/types";

/**
 * Materiality (Phase 4A.2). `computeMateriality` is a pure copy/clamp of
 * `ReasoningFindingSummary.personalImpact` — no financial calculation of
 * any kind happens here or anywhere else in this feature.
 *
 * `assessMateriality` is the personalization stage: it may REORDER
 * `alternativeConclusions` for display and suggest which to visually
 * collapse, but it never constructs a new `ReasoningConclusion` and never
 * reassigns a field on one — `causalLanguageTier`/`status`/
 * `contradictionSeverity` (on the underlying `ReasoningHypothesis`) and each
 * conclusion's own fields are read-only inputs to the sort, never outputs
 * this module writes to.
 */

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

/** A pure copy of the finding's own already-computed `personalImpact` — never a new estimate. */
export function computeMateriality(finding: ReasoningFindingSummary): number {
  return Math.round(clamp(finding.personalImpact));
}

const LOW_MATERIALITY_FLOOR = 30;

export type MaterialityInput = {
  finding: ReasoningFindingSummary;
  alternativeConclusions: ReasoningConclusion[];
  hypothesesById: Map<string, ReasoningHypothesis>;
};

export type MaterialityAssessment = {
  materiality: number;
  /** Same `ReasoningConclusion` object references as the input, only reordered — display order, never a content change. */
  orderedAlternativeConclusions: ReasoningConclusion[];
  /** hypothesisIds a caller may choose to visually de-emphasize — never a deletion, never a status change. */
  collapsedHypothesisIds: string[];
};

/**
 * Reorders `alternativeConclusions` by their underlying hypothesis's
 * `researchConfidence` (descending, `hypothesisId` tie-break) — a pure
 * display-ordering choice. When overall `materiality` is low, every
 * alternative past the top-ranked one is suggested for collapse; this NEVER
 * removes an alternative from `orderedAlternativeConclusions` itself (still
 * present, still traceable) — only marks it as a UI hint.
 */
export function assessMateriality(input: MaterialityInput): MaterialityAssessment {
  const materiality = computeMateriality(input.finding);

  const orderedAlternativeConclusions = [...input.alternativeConclusions].sort((a, b) => {
    const confidenceA = input.hypothesesById.get(a.hypothesisId)?.researchConfidence ?? 0;
    const confidenceB = input.hypothesesById.get(b.hypothesisId)?.researchConfidence ?? 0;
    if (confidenceB !== confidenceA) return confidenceB - confidenceA;
    return a.hypothesisId.localeCompare(b.hypothesisId);
  });

  const collapsedHypothesisIds =
    materiality < LOW_MATERIALITY_FLOOR
      ? orderedAlternativeConclusions.slice(1).map((conclusion) => conclusion.hypothesisId)
      : [];

  return { materiality, orderedAlternativeConclusions, collapsedHypothesisIds };
}
