import type { DirectionComputation } from "@/features/signal-engine/direction";
import type {
  SignalEvidenceRef,
  SignalFreshnessState,
  SignalStrength,
  SignalStrengthBand,
} from "@/features/signal-engine/types";

/**
 * Signal strength — a bounded, reproducible internal 0-100 score with
 * explicit deterministic components, mapped onto calibrated bands. The
 * score exists for lifecycle delta detection and auditability; no UI
 * decision exposes it as a user-facing "82/100" in this phase.
 *
 * Exact calculation (every term emitted as `component:<name>=<value>`):
 *   support     = min(40, supportBase × 3)   supportBase = dominant-side
 *                 weight (total directional+mixed weight for NEUTRAL)
 *   diversity   = min(15, distinct evidence families across supporting
 *                 refs × 5)                 (diversity over volume — same
 *                 rule Fusion's own confidence scoring uses)
 *   confidence  = round(max supporting situation confidence × 0.25) ≤ 25
 *   freshness   = FRESH +10 / AGING +5 / else 0
 *   opposition  = −min(20, opposing-side weight × 3)
 *   conflicts   = −min(10, total situation conflict count × 2)
 * clamped to [0, 100]. Bands: ≥70 STRONG, ≥45 MODERATE, else WEAK
 * (`NONE` reserved for INSUFFICIENT_EVIDENCE). Zero LLM input anywhere.
 */

export const STRENGTH_STRONG_MIN_SCORE = 70;
export const STRENGTH_MODERATE_MIN_SCORE = 45;

function bandForScore(score: number): SignalStrengthBand {
  if (score >= STRENGTH_STRONG_MIN_SCORE) return "STRONG";
  if (score >= STRENGTH_MODERATE_MIN_SCORE) return "MODERATE";
  return "WEAK";
}

export function computeStrength(
  computation: DirectionComputation,
  refs: SignalEvidenceRef[],
  freshness: SignalFreshnessState,
): SignalStrength {
  if (computation.direction === "INSUFFICIENT_EVIDENCE") {
    return { score: 0, band: "NONE", components: ["component:insufficient-evidence=0"] };
  }

  const supporting = refs.filter((ref) => ref.supportStatus === "SUPPORTING");

  const supportBase =
    computation.direction === "NEUTRAL"
      ? computation.positiveWeight + computation.negativeWeight + computation.mixedWeight
      : computation.dominantWeight;
  const support = Math.min(40, supportBase * 3);

  const families = new Set<string>();
  for (const ref of supporting) {
    for (const family of ref.evidenceFamilies) families.add(family);
  }
  const diversity = Math.min(15, families.size * 5);

  const maxConfidence = supporting.reduce((max, ref) => Math.max(max, ref.confidenceScore), 0);
  const confidence = Math.min(25, Math.round(maxConfidence * 0.25));

  const freshnessBonus = freshness === "FRESH" ? 10 : freshness === "AGING" ? 5 : 0;

  const oppositionPenalty = -Math.min(20, computation.opposingWeight * 3);

  const conflictCount = supporting.reduce((sum, ref) => sum + ref.conflictCount, 0);
  const conflictPenalty = -Math.min(10, conflictCount * 2);

  const raw =
    support + diversity + confidence + freshnessBonus + oppositionPenalty + conflictPenalty;
  const score = Math.max(0, Math.min(100, raw));

  return {
    score,
    band: bandForScore(score),
    components: [
      `component:support=${support}`,
      `component:diversity=${diversity}`,
      `component:confidence=${confidence}`,
      `component:freshness=${freshnessBonus}`,
      `component:opposition=${oppositionPenalty}`,
      `component:conflicts=${conflictPenalty}`,
    ],
  };
}
