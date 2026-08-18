import { deriveEffectiveRiskProfile } from "@/features/investment-profile/risk";
import type { PersonalInvestmentProfile } from "@/features/investment-profile/types";

/**
 * Test-only fixture builder (never imported by production code — same
 * convention as `research-engine/test-fixtures.ts`). `effectiveRiskProfile`/
 * `riskProfileConflict`/`profileConfidence` are always recomputed from
 * whatever stated/behavioral overrides are passed, matching how
 * `service.ts`'s `mapProfileRow` never trusts a stale stored value.
 */
export function buildPersonalInvestmentProfileFixture(
  overrides: Partial<PersonalInvestmentProfile> = {},
): PersonalInvestmentProfile {
  const base: PersonalInvestmentProfile = {
    goal: null,
    secondaryGoal: null,
    statedRiskLabel: null,
    behavioralRiskReaction: null,
    portfolioDeclineTolerance: null,
    effectiveRiskProfile: "BALANCED",
    riskProfileConflict: false,
    riskProfileConflictReason: null,
    investmentHorizon: "MEDIUM_TERM",
    activityStyle: null,
    investableCapitalRange: null,
    monthlyContributionRange: null,
    deployableCapitalAmount: null,
    deployableCapitalTotalCash: null,
    deployableCapitalReservedCash: null,
    deployableCapitalCurrency: null,
    deployableCapitalUpdatedAt: null,
    positionLossTolerance: null,
    profitProtectionPreference: null,
    concentrationComfort: null,
    liquidityNeed: null,
    experienceLevel: null,
    maxSinglePositionWeightPercent: null,
    targetPositionCount: null,
    preferredAssetClasses: [],
    excludedAssetClasses: [],
    profileConfidence: "LOW",
    completedAt: null,
    updatedAt: null,
    version: 1,
  };

  const merged = { ...base, ...overrides };
  const {
    effectiveRiskProfile,
    riskProfileConflict,
    conflictReason: riskProfileConflictReason,
  } = deriveEffectiveRiskProfile({
    statedRiskLabel: merged.statedRiskLabel,
    behavioralRiskReaction: merged.behavioralRiskReaction,
    portfolioDeclineTolerance: merged.portfolioDeclineTolerance,
  });

  return { ...merged, effectiveRiskProfile, riskProfileConflict, riskProfileConflictReason };
}

/** Phase 45 Scenario A — Conservative profit protector. */
export const CONSERVATIVE_PROFIT_PROTECTOR_FIXTURE = buildPersonalInvestmentProfileFixture({
  goal: "CAPITAL_PRESERVATION",
  statedRiskLabel: "CONSERVATIVE",
  behavioralRiskReaction: "REDUCE_QUICKLY",
  portfolioDeclineTolerance: "UNDER_5",
  investmentHorizon: "LONG_TERM",
  activityStyle: "LOW_ACTIVITY",
  positionLossTolerance: "TOL_3",
  profitProtectionPreference: "PROTECT_EARLY",
  concentrationComfort: "SMALL_POSITIONS",
  liquidityNeed: "POSSIBLY",
  completedAt: "2026-08-14T00:00:00.000Z",
});

/** Phase 45 Scenario B — Balanced investor. */
export const BALANCED_INVESTOR_FIXTURE = buildPersonalInvestmentProfileFixture({
  goal: "BALANCED",
  statedRiskLabel: "BALANCED",
  behavioralRiskReaction: "WAIT",
  portfolioDeclineTolerance: "10_TO_20",
  investmentHorizon: "MEDIUM_TERM",
  activityStyle: "BALANCED_ACTIVITY",
  positionLossTolerance: "TOL_10",
  profitProtectionPreference: "BALANCED",
  concentrationComfort: "MODERATE",
  liquidityNeed: "POSSIBLY",
  completedAt: "2026-08-14T00:00:00.000Z",
});

/** Phase 45 Scenario C — Aggressive active user. */
export const AGGRESSIVE_ACTIVE_USER_FIXTURE = buildPersonalInvestmentProfileFixture({
  goal: "AGGRESSIVE_GROWTH",
  statedRiskLabel: "AGGRESSIVE",
  behavioralRiskReaction: "ADD_ON_WEAKNESS",
  portfolioDeclineTolerance: "OVER_30",
  investmentHorizon: "SWING",
  activityStyle: "ACTIVE",
  positionLossTolerance: "TOL_20_PLUS",
  profitProtectionPreference: "LET_WINNERS_RUN",
  concentrationComfort: "CONCENTRATED",
  liquidityNeed: "LONGER_TERM",
  completedAt: "2026-08-14T00:00:00.000Z",
});

/** Phase 45 Scenario D — Contradictory user: claims aggressive but every behavioral signal says otherwise. */
export const CONTRADICTORY_USER_FIXTURE = buildPersonalInvestmentProfileFixture({
  goal: "AGGRESSIVE_GROWTH",
  statedRiskLabel: "AGGRESSIVE",
  behavioralRiskReaction: "REDUCE_QUICKLY",
  portfolioDeclineTolerance: "UNDER_5",
  investmentHorizon: "SHORT_TERM",
  activityStyle: "ACTIVE",
  positionLossTolerance: "TOL_20_PLUS",
  profitProtectionPreference: "PROTECT_EARLY",
  liquidityNeed: "SOON",
  completedAt: "2026-08-14T00:00:00.000Z",
});

/** Phase 45 Scenario E — Incomplete user: only goal + market preferences. */
export const INCOMPLETE_USER_FIXTURE = buildPersonalInvestmentProfileFixture({
  goal: "CAPITAL_GROWTH",
  preferredAssetClasses: ["stocks", "etfs"],
});
