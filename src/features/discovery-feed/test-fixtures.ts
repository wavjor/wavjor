import type { DecisionGuidanceAssessment } from "@/features/decision-guidance/types";
import { buildPersonalRelevanceAssessment as buildPersonalRelevanceAssessmentBase } from "@/features/decision-guidance/test-fixtures";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";

/** Test-only fixture builders for the Discovery Feed module — never imported by production code. */

export function buildPersonalRelevanceAssessmentForRecord(
  overrides: Partial<PersonalRelevanceAssessment> = {},
): PersonalRelevanceAssessment {
  return buildPersonalRelevanceAssessmentBase(overrides);
}

export function buildDecisionGuidanceAssessment(
  overrides: { setupQualityScore?: number; actionConfidenceScore?: number } = {},
): DecisionGuidanceAssessment {
  const setupQualityScore = overrides.setupQualityScore ?? 60;
  const actionConfidenceScore = overrides.actionConfidenceScore ?? 60;
  return {
    setupQuality: {
      score: setupQualityScore,
      band:
        setupQualityScore >= 75
          ? "EXCEPTIONAL"
          : setupQualityScore >= 50
            ? "HIGH_QUALITY"
            : "EARLY_SETUP",
      hardGateApplied: false,
      reasonCodes: ["fixture"],
    },
    actionConfidence: {
      score: actionConfidenceScore,
      band: actionConfidenceScore >= 70 ? "HIGH" : actionConfidenceScore >= 35 ? "MODERATE" : "LOW",
      reasonCodes: ["fixture"],
    },
    action: "MONITOR",
    strongActionEligibility: "BLOCKED_POLICY",
    positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: ["fixture"] },
    reasonCodes: ["fixture"],
  };
}
