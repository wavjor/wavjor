import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type {
  DecisionGuidanceInput,
  DecisionGuidanceTruthInput,
  SetupQualityAssessment,
} from "@/features/decision-guidance/types";

/** Test-only fixture builders for the Decision Guidance module — never imported by production code. */

export function buildPersonalRelevanceAssessment(
  overrides: Partial<PersonalRelevanceAssessment> = {},
): PersonalRelevanceAssessment {
  return {
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: true,
    isWatchlisted: false,
    portfolioWeightPercent: 10,
    riskAlignment: "ALIGNED",
    horizonAlignment: "ALIGNED",
    reasonCodes: ["fixture"],
    ...overrides,
  };
}

export function buildSetupQualityAssessment(
  overrides: Partial<SetupQualityAssessment> = {},
): SetupQualityAssessment {
  return {
    score: 60,
    band: "HIGH_QUALITY",
    hardGateApplied: false,
    reasonCodes: ["fixture"],
    ...overrides,
  };
}

export function buildDecisionGuidanceTruthInput(
  overrides: Partial<DecisionGuidanceTruthInput> = {},
): DecisionGuidanceTruthInput {
  return {
    isSimulated: false,
    provenance: "LIVE",
    direction: "POSITIVE",
    freshness: "FRESH",
    evidenceQuality: { liveSupportingCount: 2, familyCount: 2, maxConfidenceScore: 80 },
    signalLink: {
      signalId: "sig:asset:AAPL",
      lifecycle: "ACTIVE",
      direction: "POSITIVE",
      strengthBand: "STRONG",
      strengthScore: 75,
      actionDirection: "WATCH",
      updatedAt: "2026-08-13T00:00:00.000Z",
      provenance: "LIVE",
      isSimulated: false,
    },
    cause: null,
    thesis: {
      state: "CONFIRMED",
      sinceAt: "2026-08-01T00:00:00.000Z",
      previousState: null,
      reasonCodes: ["fixture"],
      confirmationScore: 70,
      horizon: "SWING",
      cause: null,
      materialUpdates: [],
    },
    ...overrides,
  };
}

export function buildDecisionGuidanceInput(
  overrides: Partial<DecisionGuidanceInput> = {},
): DecisionGuidanceInput {
  return {
    ...buildDecisionGuidanceTruthInput(),
    personalRelevance: buildPersonalRelevanceAssessment(),
    riskProfile: "BALANCED",
    ...overrides,
  };
}
