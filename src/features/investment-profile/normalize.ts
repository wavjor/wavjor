import type {
  DecisionUserProfile,
  PersonalInvestmentProfile,
  PersonalInvestmentProfileCompleteness,
} from "@/features/investment-profile/types";

/**
 * Phase 26 — the ONE place a raw `PersonalInvestmentProfile` is flattened
 * into the normalized contract future engines consume. Decision Guidance
 * V2 (and anything else) must call this rather than reading onboarding
 * columns/answers independently, so every consumer agrees on what
 * "decision ready" means.
 */
export function toDecisionUserProfile(
  profile: PersonalInvestmentProfile,
  completeness: PersonalInvestmentProfileCompleteness,
): DecisionUserProfile {
  return {
    effectiveRiskProfile: profile.effectiveRiskProfile,
    horizon: profile.investmentHorizon,
    activityStyle: profile.activityStyle,
    lossTolerance: profile.positionLossTolerance,
    profitProtectionStyle: profile.profitProtectionPreference,
    concentrationTolerance: profile.concentrationComfort,
    capitalContext: {
      investableCapitalRange: profile.investableCapitalRange,
      monthlyContributionRange: profile.monthlyContributionRange,
    },
    liquidityConstraint: profile.liquidityNeed,
    assetPreferences: {
      preferred: profile.preferredAssetClasses,
      excluded: profile.excludedAssetClasses,
    },
    profileConfidence: profile.profileConfidence,
    decisionReady: completeness.decisionReadyProfile,
  };
}
