import type { PriorityBand, SignalStrength } from "@/features/intelligence-engine/types";

/** Maps the four qualitative strength tiers (section 7) onto the numeric scale `computePriority()` needs — a fixed, evaluator-agnostic mapping so "STRONG" always contributes the same weight to priority regardless of which evaluator produced it. */
const STRENGTH_SCORE: Record<SignalStrength, number> = {
  WEAK: 20,
  MODERATE: 50,
  STRONG: 75,
  VERY_STRONG: 95,
};

export function strengthToScore(strength: SignalStrength): number {
  return STRENGTH_SCORE[strength];
}

export function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

/** Section 8 — below this, an evaluator must suppress the signal outright rather than emit it with a low score. */
export const CONFIDENCE_MIN_USABLE = 60;

/** Section 10 — 80-100 HIGH / 60-79 MEDIUM / 40-59 LOW / below 40 SUPPRESS. */
export function priorityBandFromScore(score: number): PriorityBand {
  if (score >= 80) return "HIGH";
  if (score >= 60) return "MEDIUM";
  if (score >= 40) return "LOW";
  return "SUPPRESS";
}

/**
 * Section 10's exact weighted formula. `strength` is converted via
 * `strengthToScore()` before weighting; `personalImpact`/`confidence`/
 * `novelty` are already 0-100 by the time they reach here (see each
 * evaluator + `novelty.ts`). Rounded and clamped so a caller never has to
 * re-guard against a rounding-induced 100.4 or -0.2.
 */
export function computePriority(input: {
  personalImpact: number;
  strength: SignalStrength;
  confidence: number;
  novelty: number;
}): number {
  const raw =
    input.personalImpact * 0.35 +
    strengthToScore(input.strength) * 0.25 +
    input.confidence * 0.2 +
    input.novelty * 0.2;
  return Math.round(clamp(raw));
}
