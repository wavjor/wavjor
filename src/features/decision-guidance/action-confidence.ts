import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type {
  ActionConfidenceAssessment,
  ActionConfidenceBand,
  SetupQualityAssessment,
} from "@/features/decision-guidance/types";

/**
 * Market Intelligence V2 Phase 6 — Personal Action Confidence. "How
 * confidently can Wavjor guide THIS user?" Setup Quality (objective) plus
 * Personal Relevance/risk/horizon fit (Phase 5, read-only) — never a
 * re-derivation of either. A `NOT_ALIGNED_WITH_YOUR_RISK_PROFILE`/
 * `MISMATCHED` situation lowers confidence, it never hides the underlying
 * Setup Quality or `relevanceClass` (see `personal-relevance` module doc
 * comment — the same "never hidden" discipline applies one layer up here).
 */

const SETUP_QUALITY_WEIGHT = 0.6; // setupQuality.score (0-100) -> up to 60 points

const RELEVANCE_CLASS_POINTS: Record<string, number> = {
  DIRECTLY_AFFECTS_YOU: 25,
  RELEVANT_TO_YOU: 15,
  BROADER_OPPORTUNITY: 10,
  MARKET_WIDE: 0,
};

const HORIZON_ALIGNMENT_POINTS: Record<string, number> = {
  ALIGNED: 15,
  UNKNOWN: 5,
  MISMATCHED: 0,
};

const RISK_MISALIGNMENT_PENALTY = 20;
const RISK_UNKNOWN_PENALTY = 5;

const LOW_CEILING = 35;
const MODERATE_CEILING = 70;

function bandForScore(score: number): ActionConfidenceBand {
  if (score < LOW_CEILING) return "LOW";
  if (score < MODERATE_CEILING) return "MODERATE";
  return "HIGH";
}

export function computeActionConfidence(
  setupQuality: SetupQualityAssessment,
  personalRelevance: PersonalRelevanceAssessment | null,
): ActionConfidenceAssessment {
  const reasonCodes: string[] = [];

  // A hard-gated (IGNORE) setup can never be guided confidently, regardless
  // of how relevant it is to this user — fail closed, same as Setup
  // Quality's own hard-gate discipline.
  if (setupQuality.hardGateApplied) {
    reasonCodes.push("action-confidence:setup-quality-hard-gate");
    return { score: 0, band: "LOW", reasonCodes };
  }

  let score = Math.round(setupQuality.score * SETUP_QUALITY_WEIGHT);
  reasonCodes.push(`action-confidence:setup-quality-contribution=${score}`);

  if (!personalRelevance) {
    reasonCodes.push("action-confidence:no-personal-relevance-layer");
    const clamped = Math.min(100, Math.max(0, score));
    return { score: clamped, band: bandForScore(clamped), reasonCodes };
  }

  const relevancePoints = RELEVANCE_CLASS_POINTS[personalRelevance.relevanceClass] ?? 0;
  score += relevancePoints;
  reasonCodes.push(`action-confidence:relevance-contribution=${relevancePoints}`);

  const horizonPoints = HORIZON_ALIGNMENT_POINTS[personalRelevance.horizonAlignment] ?? 0;
  score += horizonPoints;
  reasonCodes.push(`action-confidence:horizon-contribution=${horizonPoints}`);

  if (personalRelevance.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE") {
    score -= RISK_MISALIGNMENT_PENALTY;
    reasonCodes.push(`action-confidence:risk-misalignment-penalty=${RISK_MISALIGNMENT_PENALTY}`);
  } else if (personalRelevance.riskAlignment === "UNKNOWN") {
    score -= RISK_UNKNOWN_PENALTY;
    reasonCodes.push(`action-confidence:risk-unknown-penalty=${RISK_UNKNOWN_PENALTY}`);
  }

  const clamped = Math.min(100, Math.max(0, score));
  return { score: clamped, band: bandForScore(clamped), reasonCodes };
}
