import type { SignalEvidenceRef, SignalMarketDirection } from "@/features/signal-engine/types";

/**
 * Market direction — deterministic, explainable, computed with ZERO
 * personal input (this module never sees holdings/watchlist at all).
 *
 * Each SUPPORTING evidence ref casts a weighted vote:
 *
 *   weight = importance band (HIGH=3 / MEDIUM=2 / LOW=1)
 *          × confidence factor (situation confidence ≥ 60 → 2, else 1)
 *          × role factor (PRIMARY=2 / CONTEXTUAL=1)
 *
 * POSITIVE/NEGATIVE votes accumulate per side; MIXED situations accumulate
 * as explicit conflict weight (they are genuinely two-sided upstream, so
 * they may never be forced onto one side). Only refs `evidence.ts` already
 * classified SUPPORTING (live, fresh, directional) vote — excluded/mock/
 * stale evidence contributes exactly zero, per the Critical Data Integrity
 * Rule.
 *
 * Decision rules, in order (each emits its reason code):
 * 1. No supporting evidence → INSUFFICIENT_EVIDENCE.
 * 2. Mixed-only evidence with enough weight → NEUTRAL; below minimum →
 *    INSUFFICIENT_EVIDENCE.
 * 3. Both sides present and the dominant side is not ≥ 2× the opposing
 *    side → NEUTRAL (genuinely conflicting high-quality evidence is never
 *    forced into a direction).
 * 4. Mixed weight alone matching/exceeding the dominant side → NEUTRAL.
 * 5. Dominant side below the minimum support weight →
 *    INSUFFICIENT_EVIDENCE.
 * 6. Otherwise → the dominant side.
 */

export const IMPORTANCE_WEIGHT: Record<"HIGH" | "MEDIUM" | "LOW", number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};
export const CONFIDENCE_FACTOR_THRESHOLD = 60;
export const PRIMARY_ROLE_FACTOR = 2;
export const CONTEXTUAL_ROLE_FACTOR = 1;
/** A single primary MEDIUM-importance, high-confidence situation (2×2×2=8) clears this; a lone contextual LOW/low-confidence one (1×1×1=1) does not. */
export const MIN_DIRECTIONAL_SUPPORT_WEIGHT = 4;
/** The dominant side must be at least this multiple of the opposing side, else the evidence is honestly conflicting → NEUTRAL. */
export const DIRECTION_DOMINANCE_RATIO = 2;

export function weightForRef(ref: SignalEvidenceRef): number {
  const importance = IMPORTANCE_WEIGHT[ref.importanceBand];
  const confidenceFactor = ref.confidenceScore >= CONFIDENCE_FACTOR_THRESHOLD ? 2 : 1;
  const roleFactor = ref.role === "PRIMARY" ? PRIMARY_ROLE_FACTOR : CONTEXTUAL_ROLE_FACTOR;
  return importance * confidenceFactor * roleFactor;
}

export type DirectionComputation = {
  direction: SignalMarketDirection;
  reasons: string[];
  positiveWeight: number;
  negativeWeight: number;
  mixedWeight: number;
  /** The winning side's weight (0 when no direction was determined) — reused by `strength.ts`. */
  dominantWeight: number;
  /** The losing side's weight — feeds the opposition penalty in `strength.ts`. */
  opposingWeight: number;
};

export function computeDirection(refs: SignalEvidenceRef[]): DirectionComputation {
  let positiveWeight = 0;
  let negativeWeight = 0;
  let mixedWeight = 0;

  for (const ref of refs) {
    if (ref.supportStatus !== "SUPPORTING") continue;
    const weight = weightForRef(ref);
    if (ref.direction === "POSITIVE") positiveWeight += weight;
    else if (ref.direction === "NEGATIVE") negativeWeight += weight;
    else if (ref.direction === "MIXED") mixedWeight += weight;
  }

  const base = { positiveWeight, negativeWeight, mixedWeight };
  const weightReasons = [
    `weights:positive=${positiveWeight}`,
    `weights:negative=${negativeWeight}`,
    `weights:mixed=${mixedWeight}`,
  ];

  if (positiveWeight === 0 && negativeWeight === 0 && mixedWeight === 0) {
    return {
      ...base,
      direction: "INSUFFICIENT_EVIDENCE",
      reasons: ["direction:no-evidentiary-support", ...weightReasons],
      dominantWeight: 0,
      opposingWeight: 0,
    };
  }

  if (positiveWeight === 0 && negativeWeight === 0) {
    if (mixedWeight >= MIN_DIRECTIONAL_SUPPORT_WEIGHT) {
      return {
        ...base,
        direction: "NEUTRAL",
        reasons: ["direction:mixed-direction-evidence-only", ...weightReasons],
        dominantWeight: 0,
        opposingWeight: 0,
      };
    }
    return {
      ...base,
      direction: "INSUFFICIENT_EVIDENCE",
      reasons: ["direction:directional-support-below-minimum", ...weightReasons],
      dominantWeight: 0,
      opposingWeight: 0,
    };
  }

  const dominantWeight = Math.max(positiveWeight, negativeWeight);
  const opposingWeight = Math.min(positiveWeight, negativeWeight);

  if (opposingWeight > 0 && dominantWeight < opposingWeight * DIRECTION_DOMINANCE_RATIO) {
    return {
      ...base,
      direction: "NEUTRAL",
      reasons: ["direction:conflicting-evidence-no-dominance", ...weightReasons],
      dominantWeight,
      opposingWeight,
    };
  }

  if (mixedWeight >= dominantWeight && mixedWeight >= MIN_DIRECTIONAL_SUPPORT_WEIGHT) {
    return {
      ...base,
      direction: "NEUTRAL",
      reasons: ["direction:mixed-evidence-outweighs-directional", ...weightReasons],
      dominantWeight,
      opposingWeight,
    };
  }

  if (dominantWeight < MIN_DIRECTIONAL_SUPPORT_WEIGHT) {
    return {
      ...base,
      direction: "INSUFFICIENT_EVIDENCE",
      reasons: ["direction:directional-support-below-minimum", ...weightReasons],
      dominantWeight,
      opposingWeight,
    };
  }

  const direction: SignalMarketDirection =
    positiveWeight > negativeWeight ? "POSITIVE" : "NEGATIVE";
  const reasons = [`direction:dominant-side=${direction.toLowerCase()}`, ...weightReasons];
  if (opposingWeight > 0) reasons.push("direction:opposing-evidence-present");
  return { ...base, direction, reasons, dominantWeight, opposingWeight };
}
