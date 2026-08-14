import { describe, expect, it } from "vitest";
import { toDecisionUserProfile } from "@/features/investment-profile/normalize";
import { computePersonalInvestmentProfileCompleteness } from "@/features/investment-profile/completeness";
import {
  AGGRESSIVE_ACTIVE_USER_FIXTURE,
  BALANCED_INVESTOR_FIXTURE,
  INCOMPLETE_USER_FIXTURE,
} from "@/features/investment-profile/test-fixtures";

describe("toDecisionUserProfile", () => {
  it("flattens every field Decision Guidance V2 will need for market-level guidance", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(BALANCED_INVESTOR_FIXTURE, 0);
    const decisionProfile = toDecisionUserProfile(BALANCED_INVESTOR_FIXTURE, completeness);

    expect(decisionProfile.effectiveRiskProfile).toBe("BALANCED");
    expect(decisionProfile.horizon).toBe("MEDIUM_TERM");
    expect(decisionProfile.activityStyle).toBe("BALANCED_ACTIVITY");
    expect(decisionProfile.lossTolerance).toBe("TOL_10");
    expect(decisionProfile.profitProtectionStyle).toBe("BALANCED");
    expect(decisionProfile.concentrationTolerance).toBe("MODERATE");
    expect(decisionProfile.liquidityConstraint).toBe("POSSIBLY");
    expect(decisionProfile.decisionReady).toBe(true);
  });

  it("carries capital context and asset preferences through untouched", () => {
    const profile = { ...AGGRESSIVE_ACTIVE_USER_FIXTURE, investableCapitalRange: "OVER_100K" as const };
    const completeness = computePersonalInvestmentProfileCompleteness(profile, 0);
    const decisionProfile = toDecisionUserProfile(profile, completeness);
    expect(decisionProfile.capitalContext.investableCapitalRange).toBe("OVER_100K");
  });

  it("an incomplete profile normalizes to decisionReady: false, never silently promoted", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(INCOMPLETE_USER_FIXTURE, 0);
    const decisionProfile = toDecisionUserProfile(INCOMPLETE_USER_FIXTURE, completeness);
    expect(decisionProfile.decisionReady).toBe(false);
  });
});
