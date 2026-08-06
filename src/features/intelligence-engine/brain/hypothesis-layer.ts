import type { Hypothesis, HypothesisSetSummary } from "@/features/intelligence-engine/brain/types";

/** A hypothesis needs at least this much confidence to ever be called "strongly supported" — below this, even the best available explanation is treated as insufficient rather than certain. */
const SUPPORTED_MIN_CONFIDENCE = 70;
/** If the top two viable hypotheses' confidence is within this gap, neither is clearly ahead — that's "competing", not "strongly supported". */
const COMPETING_CONFIDENCE_GAP = 15;

/**
 * Structural guard (section 8 of the refinement memo — "prevents unsupported
 * causal claims"): a hypothesis can only ever be `SUPPORTED` if it actually
 * carries real supporting evidence ids. A future Reasoning/Research Engine
 * that tries to mark something `SUPPORTED` with zero supporting evidence
 * produces an object this function treats as invalid — same enforcement
 * *pattern* `validateOrThrow()` already applies to AI provider output in
 * `ai-analysis/service.ts`, extended to this new type.
 */
export function isValidHypothesis(hypothesis: Hypothesis): boolean {
  if (hypothesis.status === "SUPPORTED" && hypothesis.supportingEvidenceIds.length === 0)
    return false;
  return true;
}

/**
 * The Hypothesis Layer's summarizer (accepted Phase 1.5 architecture,
 * section 17). Pure function over a hypothesis *set's* structure
 * (confidence/status/evidence-id counts) — never over any hypothesis's
 * prose, so it can never be talked into premature certainty by
 * confident-sounding AI-generated text. Phase 1 never generates a
 * `Hypothesis`, so this is always called with `[]` today — it deterministically
 * returns `insufficient-evidence`, exactly the honest state Phase 1 should
 * report for anything it can't explain.
 */
export function summarizeHypotheses(hypotheses: Hypothesis[]): HypothesisSetSummary {
  const viable = hypotheses
    .filter(isValidHypothesis)
    .filter((hypothesis) => hypothesis.status !== "REJECTED" && hypothesis.status !== "WEAKENED");
  if (viable.length === 0) return { kind: "insufficient-evidence" };

  const sorted = [...viable].sort((a, b) => b.confidence - a.confidence);
  const [top, second] = sorted;

  if (top.confidence < SUPPORTED_MIN_CONFIDENCE) return { kind: "insufficient-evidence" };

  const hasRealConflict = viable.some(
    (hypothesis) =>
      hypothesis.conflictingEvidenceIds.length > 0 && hypothesis.supportingEvidenceIds.length > 0,
  );
  if (hasRealConflict && viable.length > 1) {
    return {
      kind: "conflicting",
      hypothesisIds: viable.map((hypothesis) => hypothesis.hypothesisId),
    };
  }

  if (second && top.confidence - second.confidence <= COMPETING_CONFIDENCE_GAP) {
    return { kind: "competing", hypothesisIds: [top.hypothesisId, second.hypothesisId] };
  }

  if (top.supportingEvidenceIds.length === 0) return { kind: "insufficient-evidence" };
  return { kind: "strongly-supported", hypothesisId: top.hypothesisId };
}
