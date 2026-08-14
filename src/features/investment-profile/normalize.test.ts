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
    const decisionProfile = toDecisionUserProfile(BALANCED_INVESTOR_FIXTURE, completeness, "2026-08-14T12:00:00.000Z");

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
    const decisionProfile = toDecisionUserProfile(profile, completeness, "2026-08-14T12:00:00.000Z");
    expect(decisionProfile.capitalContext.investableCapitalRange).toBe("OVER_100K");
  });

  it("an incomplete profile normalizes to decisionReady: false, never silently promoted", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(INCOMPLETE_USER_FIXTURE, 0);
    const decisionProfile = toDecisionUserProfile(INCOMPLETE_USER_FIXTURE, completeness, "2026-08-14T12:00:00.000Z");
    expect(decisionProfile.decisionReady).toBe(false);
  });

  it("Cash / Deployable Capital V1 — no deployable capital data -> UNKNOWN, never a fabricated zero", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(INCOMPLETE_USER_FIXTURE, 0);
    const decisionProfile = toDecisionUserProfile(INCOMPLETE_USER_FIXTURE, completeness, "2026-08-14T12:00:00.000Z");
    expect(decisionProfile.deployableCapitalContext.status).toBe("UNKNOWN");
    expect(decisionProfile.deployableCapitalContext.deployableCapital).toBeNull();
  });

  it("Cash / Deployable Capital V1 — a real user-entered amount flows through to deployableCapitalContext", () => {
    const profile = {
      ...BALANCED_INVESTOR_FIXTURE,
      deployableCapitalAmount: 5000,
      deployableCapitalUpdatedAt: "2026-08-14T00:00:00.000Z",
    };
    const completeness = computePersonalInvestmentProfileCompleteness(profile, 0);
    const decisionProfile = toDecisionUserProfile(profile, completeness, "2026-08-14T12:00:00.000Z");
    expect(decisionProfile.deployableCapitalContext.status).toBe("KNOWN");
    expect(decisionProfile.deployableCapitalContext.deployableCapital).toBe(5000);
  });

  it("Cash / Deployable Capital V1 — never derives a deployable figure from investableCapitalRange (Phase 3/23)", () => {
    const profile = { ...BALANCED_INVESTOR_FIXTURE, investableCapitalRange: "OVER_100K" as const };
    const completeness = computePersonalInvestmentProfileCompleteness(profile, 0);
    const decisionProfile = toDecisionUserProfile(profile, completeness, "2026-08-14T12:00:00.000Z");
    expect(decisionProfile.deployableCapitalContext.status).toBe("UNKNOWN");
    expect(decisionProfile.capitalContext.investableCapitalRange).toBe("OVER_100K");
  });
});
