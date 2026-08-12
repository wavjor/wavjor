import type {
  CauseDirectionFit,
  CauseEvidenceCoverage,
  CauseTemporalFit,
} from "@/features/cause-attribution/types";

/**
 * Phase 3I — deterministic confidence scoring. Small, explainable, additive/
 * subtractive components only (same shape as `intelligence-fusion/scoring.ts`'s
 * `computeFusionConfidence()`: a base, a handful of bonuses, a handful of
 * penalties, clamped) — deliberately NOT dozens of micro-weights, and NEVER
 * the sole basis for classification (`classification.ts`'s gates decide the
 * class; this score only explains how well-evidenced that class is).
 */

const BASE = 30;
const CATALYST_LIKE_PRIMARY_BONUS = 25;
const TEMPORAL_FIT_BONUS: Record<CauseTemporalFit, number> = {
  STRONG: 20,
  MODERATE: 10,
  WEAK: 0,
  UNKNOWN: 0,
};
const DIRECTION_FIT_ADJUSTMENT: Record<CauseDirectionFit, number> = {
  ALIGNED: 15,
  MIXED: 0,
  CONTRADICTORY: -20,
  UNKNOWN: 0,
};
const COVERAGE_BONUS: Record<CauseEvidenceCoverage, number> = {
  HIGH: 10,
  MODERATE: 5,
  LOW: 0,
};
const CONTRADICTION_PENALTY_PER_ITEM = 10;
const CONTRADICTION_PENALTY_MAX = 20;
const SIMULATED_PENALTY = 30;
const MIN_SCORE = 5;
const MAX_SCORE = 95;

export type ConfidenceInput = {
  hasPrimaryDriver: boolean;
  primaryDriverIsCatalystLike: boolean;
  temporalFit: CauseTemporalFit;
  directionFit: CauseDirectionFit;
  evidenceCoverage: CauseEvidenceCoverage;
  contradictionCount: number;
  isSimulated: boolean;
};

export function computeCauseConfidence(input: ConfidenceInput): {
  score: number;
  reasons: string[];
} {
  const reasons: string[] = [`base:${BASE}`];
  let score = BASE;

  if (input.hasPrimaryDriver && input.primaryDriverIsCatalystLike) {
    score += CATALYST_LIKE_PRIMARY_BONUS;
    reasons.push("bonus:catalyst-like-primary-driver");
  }

  const temporalBonus = TEMPORAL_FIT_BONUS[input.temporalFit];
  if (temporalBonus > 0) {
    score += temporalBonus;
    reasons.push(`bonus:temporal-fit=${input.temporalFit}`);
  }

  const directionAdjustment = DIRECTION_FIT_ADJUSTMENT[input.directionFit];
  if (directionAdjustment > 0) {
    score += directionAdjustment;
    reasons.push(`bonus:direction-fit=${input.directionFit}`);
  } else if (directionAdjustment < 0) {
    score += directionAdjustment;
    reasons.push(`penalty:direction-fit=${input.directionFit}`);
  }

  const coverageBonus = COVERAGE_BONUS[input.evidenceCoverage];
  if (coverageBonus > 0) {
    score += coverageBonus;
    reasons.push(`bonus:evidence-coverage=${input.evidenceCoverage}`);
  }

  const contradictionPenalty = Math.min(
    CONTRADICTION_PENALTY_MAX,
    input.contradictionCount * CONTRADICTION_PENALTY_PER_ITEM,
  );
  if (contradictionPenalty > 0) {
    score -= contradictionPenalty;
    reasons.push(`penalty:contradictions=${input.contradictionCount}`);
  }

  if (input.isSimulated) {
    score -= SIMULATED_PENALTY;
    reasons.push("penalty:simulated-evidence");
  }

  return { score: Math.min(MAX_SCORE, Math.max(MIN_SCORE, score)), reasons };
}
