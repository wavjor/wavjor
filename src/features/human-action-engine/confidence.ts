import type {
  HumanAction,
  HumanActionConfidenceBand,
  HumanActionPersonalContext,
  HumanActionThesisContext,
  PositionContext,
} from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 Phase 26 — Human Action confidence, a SEPARATE
 * derived measure from the existing V1 `ActionConfidenceAssessment`
 * (`decision-guidance/action-confidence.ts`, untouched). Consumes it as
 * ONE input, never blindly reused as this engine's own confidence — a
 * high setup-quality-derived score does not mean Wavjor is confident in
 * ITS OWN action recommendation once profile completeness, ownership data
 * completeness, and contradiction are also weighed.
 */

const LOW_CEILING = 40;
const MODERATE_CEILING = 70;

function bandForScore(score: number): HumanActionConfidenceBand {
  if (score < LOW_CEILING) return "LOW";
  if (score < MODERATE_CEILING) return "MODERATE";
  return "HIGH";
}

export type HumanActionConfidenceResult = { band: HumanActionConfidenceBand; score: number };

/**
 * Action-First UX V1 addendum — returns the real underlying 0-100 score
 * alongside the band. Added so the presentation layer (`presentation.ts`)
 * can show an honest "Confidence 84%" instead of either exposing the raw
 * band as a fabricated-looking fixed percentage per band, or inventing a
 * number the engine never computed. Zero change to the score formula or
 * band thresholds themselves — purely exposes a value that was already
 * being computed internally.
 */
export function computeHumanActionConfidenceResult(
  action: HumanAction,
  thesis: HumanActionThesisContext,
  personal: HumanActionPersonalContext,
  position: PositionContext | null,
): HumanActionConfidenceResult {
  let score = 0;

  // Evidence quality: agreement + coverage + technical action confidence.
  const agreementPoints: Record<string, number> = { VERY_LOW: 0, LOW: 5, MIXED: 10, HIGH: 20, VERY_HIGH: 25 };
  score += agreementPoints[thesis.health.agreement.band] ?? 0;
  score += Math.min(15, thesis.health.coverage.independentFamilyCount * 3);
  score += thesis.technicalActionConfidenceBand === "HIGH" ? 20 : thesis.technicalActionConfidenceBand === "MODERATE" ? 10 : 0;

  // Thesis health clarity — a decisive state is more actionable than a MIXED/FRAGILE one.
  const clarityPoints: Record<string, number> = {
    VERY_STRONG: 20,
    STRONG: 18,
    HEALTHY: 12,
    FRAGILE: 8,
    WEAK: 10, // a decisive WEAK read is still a clear signal, just a negative one
    INVALIDATING: 15, // a critical override is itself high-clarity
  };
  score += clarityPoints[thesis.health.state] ?? 0;

  // Profile completeness.
  if (personal.decisionProfile?.decisionReady) score += 10;
  else score -= 15;
  if (personal.decisionProfile?.profileConfidence === "HIGH") score += 5;
  else if (personal.decisionProfile?.profileConfidence === "LOW") score -= 5;

  // Ownership/cost-basis completeness.
  if (position) {
    if (position.unrealizedPLPercent === null) score -= 10;
    else score += 5;
  }

  // Contradiction lowers confidence directly, regardless of how it factored into the action itself.
  const contradictionPenalty: Record<string, number> = { NONE: 0, MINOR: 3, MODERATE: 10, STRONG: 20, CRITICAL: 30 };
  score -= contradictionPenalty[thesis.health.contradiction.severity] ?? 0;

  // Action-policy certainty — WAIT/NO_ACTION_NEEDED are inherently lower-certainty conclusions than a decisive HOLD/CONSIDER_* read.
  if (action === "WAIT" || action === "NO_ACTION_NEEDED") score -= 10;

  // Cash / Deployable Capital V1 Phase 19 — capital uncertainty lowers
  // Wavjor's confidence in ITS OWN action recommendation for the two
  // actions capital feasibility is actually about, but never touches
  // Setup Quality/Evidence Agreement/Thesis Health above (those are
  // computed before this point and are never re-read here).
  if (action === "CONSIDER_BUYING" || action === "CONSIDER_ADDING") {
    if (personal.hasDeployableCapital === null) score -= 10;
    else if (personal.deployableCapitalContext?.status === "STALE") score -= 5;
  }

  const clamped = Math.min(100, Math.max(0, score));
  return { band: bandForScore(clamped), score: clamped };
}

/** Band-only convenience wrapper — kept for callers that never needed the raw score (existing tests, any future caller that only cares about the band). */
export function computeHumanActionConfidence(
  action: HumanAction,
  thesis: HumanActionThesisContext,
  personal: HumanActionPersonalContext,
  position: PositionContext | null,
): HumanActionConfidenceBand {
  return computeHumanActionConfidenceResult(action, thesis, personal, position).band;
}
