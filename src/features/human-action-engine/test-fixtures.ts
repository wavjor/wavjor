import type { DecisionUserProfile } from "@/features/investment-profile/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { SetupQualityAssessment } from "@/features/decision-guidance/types";
import type { ThesisHealth } from "@/features/evidence-engine/health-types";
import { buildDeployableCapitalContext } from "@/features/deployable-capital/builder";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import type {
  HumanActionInput,
  HumanActionPersonalContext,
  HumanActionThesisContext,
  PositionContext,
} from "@/features/human-action-engine/types";

/** Test-only fixture builders for the Human Action Engine — never imported by production code. */

export const FIXTURE_NOW = "2026-08-14T12:00:00.000Z";

export function buildThesisHealth(overrides: Partial<ThesisHealth> = {}): ThesisHealth {
  return {
    score: 85,
    state: "STRONG",
    trend: "STABLE",
    agreement: {
      score: 85,
      band: "VERY_HIGH",
      supportingFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH"],
      contradictingFamilies: [],
      mixedFamilies: [],
      neutralFamilies: [],
      unavailableFamilies: [],
      reasonCodes: [],
    },
    coverage: {
      availableFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH"],
      supportiveFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH"],
      contradictoryFamilies: [],
      neutralFamilies: [],
      unavailableFamilies: [],
      independentFamilyCount: 3,
      supportiveItemCount: 3,
      contradictoryItemCount: 0,
    },
    contradiction: { severity: "NONE", contradictingFamilies: [], criticalContradictions: [], reasonCodes: [] },
    supportiveFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH"],
    contradictingFamilies: [],
    criticalContradictions: [],
    freshnessQuality: 90,
    previousScore: null,
    delta: null,
    materiality: null,
    rapidDeterioration: false,
    reasons: [],
    horizon: "SWING",
    asOf: FIXTURE_NOW,
    ...overrides,
  };
}

export function buildSetupQuality(overrides: Partial<SetupQualityAssessment> = {}): SetupQualityAssessment {
  return { score: 85, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [], ...overrides };
}

export function buildThesisContext(overrides: Partial<HumanActionThesisContext> = {}): HumanActionThesisContext {
  return {
    health: buildThesisHealth(),
    thesisLifecycleState: "CONFIRMED",
    causeClassification: "CONFIRMED_CATALYST",
    setupQuality: buildSetupQuality(),
    technicalActionConfidenceBand: "HIGH",
    ...overrides,
  };
}

/** Cash / Deployable Capital V1 — default fixture is honestly UNKNOWN, matching a never-visited-Settings user; tests that care about capital status override explicitly rather than relying on a fabricated default. */
export function buildDeployableCapitalContextFixture(
  overrides: Partial<Parameters<typeof buildDeployableCapitalContext>[0]> = {},
): DeployableCapitalContext {
  return buildDeployableCapitalContext(
    { amount: null, totalCash: null, reservedCash: null, currency: null, updatedAt: null, ...overrides },
    FIXTURE_NOW,
  );
}

export function buildDecisionProfile(overrides: Partial<DecisionUserProfile> = {}): DecisionUserProfile {
  return {
    effectiveRiskProfile: "BALANCED",
    horizon: "SWING",
    activityStyle: "BALANCED_ACTIVITY",
    lossTolerance: "TOL_10",
    profitProtectionStyle: "BALANCED",
    concentrationTolerance: "MODERATE",
    capitalContext: { investableCapitalRange: null, monthlyContributionRange: null },
    deployableCapitalContext: buildDeployableCapitalContextFixture(),
    liquidityConstraint: null,
    assetPreferences: { preferred: [], excluded: [] },
    profileConfidence: "HIGH",
    decisionReady: true,
    ...overrides,
  };
}

export function buildPersonalRelevance(
  overrides: Partial<PersonalRelevanceAssessment> = {},
): PersonalRelevanceAssessment {
  return {
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: false,
    isWatchlisted: false,
    portfolioWeightPercent: 0,
    riskAlignment: "ALIGNED",
    horizonAlignment: "ALIGNED",
    reasonCodes: [],
    ...overrides,
  };
}

export function buildPersonalContext(overrides: Partial<HumanActionPersonalContext> = {}): HumanActionPersonalContext {
  return {
    personalRelevance: buildPersonalRelevance(),
    decisionProfile: buildDecisionProfile(),
    hasDeployableCapital: true,
    deployableCapitalContext: buildDeployableCapitalContextFixture({ amount: 5000, updatedAt: FIXTURE_NOW }),
    assetExcluded: false,
    ...overrides,
  };
}

export function buildPositionContext(overrides: Partial<PositionContext> = {}): PositionContext {
  return {
    quantity: 10,
    averageCost: 100,
    costBasisEstimated: false,
    currentPrice: 106,
    positionValue: 1060,
    portfolioWeightPercent: 8,
    unrealizedPLPercent: 6,
    unrealizedPLAbsolute: 60,
    holdingAgeDays: 30,
    ...overrides,
  };
}

export function buildHumanActionInput(overrides: Partial<HumanActionInput> = {}): HumanActionInput {
  return {
    assetSymbol: "NVDA",
    now: FIXTURE_NOW,
    isHeld: false,
    thesisContext: buildThesisContext(),
    personalContext: buildPersonalContext(),
    position: null,
    technicalGuidance: "INVESTIGATE",
    previous: null,
    ...overrides,
  };
}
