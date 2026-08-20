import { describe, expect, it } from "vitest";
import {
  computePersonalInvestmentProfileCompleteness,
  isDecisionReadyProfile,
  isMinimumProfile,
} from "@/features/investment-profile/completeness";
import {
  AGGRESSIVE_ACTIVE_USER_FIXTURE,
  BALANCED_INVESTOR_FIXTURE,
  buildPersonalInvestmentProfileFixture,
  CONSERVATIVE_PROFIT_PROTECTOR_FIXTURE,
  CONTRADICTORY_USER_FIXTURE,
  INCOMPLETE_USER_FIXTURE,
} from "@/features/investment-profile/test-fixtures";

describe("PersonalInvestmentProfile completeness", () => {
  it("Scenario A (conservative profit protector) is decision-ready", () => {
    expect(isMinimumProfile(CONSERVATIVE_PROFIT_PROTECTOR_FIXTURE)).toBe(true);
    expect(isDecisionReadyProfile(CONSERVATIVE_PROFIT_PROTECTOR_FIXTURE)).toBe(true);
  });

  it("Scenario B (balanced investor) is decision-ready", () => {
    expect(isDecisionReadyProfile(BALANCED_INVESTOR_FIXTURE)).toBe(true);
  });

  it("Scenario C (aggressive active user) is decision-ready", () => {
    expect(isDecisionReadyProfile(AGGRESSIVE_ACTIVE_USER_FIXTURE)).toBe(true);
  });

  it("Scenario D (contradictory user) is still decision-ready as a PROFILE (all fields present) even though risk conflicts", () => {
    // Completeness and conflict are orthogonal: a contradictory user answered
    // everything, so the profile itself is complete — the conflict is
    // surfaced separately via riskProfileConflict/profileConfidence, not by
    // making the profile look incomplete.
    expect(isDecisionReadyProfile(CONTRADICTORY_USER_FIXTURE)).toBe(true);
    expect(CONTRADICTORY_USER_FIXTURE.riskProfileConflict).toBe(true);
    expect(CONTRADICTORY_USER_FIXTURE.profileConfidence).toBe("LOW");
    expect(CONTRADICTORY_USER_FIXTURE.effectiveRiskProfile).toBe("CONSERVATIVE");
  });

  it("Scenario E (incomplete user) is neither minimum nor decision-ready", () => {
    expect(isMinimumProfile(INCOMPLETE_USER_FIXTURE)).toBe(false);
    expect(isDecisionReadyProfile(INCOMPLETE_USER_FIXTURE)).toBe(false);
  });

  it("an entirely empty profile is not minimum and lists every decision-ready field as missing", () => {
    const empty = buildPersonalInvestmentProfileFixture();
    const completeness = computePersonalInvestmentProfileCompleteness(empty, 0);
    expect(completeness.minimumProfile).toBe(false);
    expect(completeness.decisionReadyProfile).toBe(false);
    expect(completeness.missingForDecisionReady.length).toBeGreaterThan(0);
    expect(completeness.missingForDecisionReady).toContain("Investment goal");
  });

  it("positionGuidanceReady requires both decision-readiness AND real holdings", () => {
    const readyNoHoldings = computePersonalInvestmentProfileCompleteness(
      BALANCED_INVESTOR_FIXTURE,
      0,
    );
    expect(readyNoHoldings.decisionReadyProfile).toBe(true);
    expect(readyNoHoldings.positionGuidanceReady).toBe(false);

    const readyWithHoldings = computePersonalInvestmentProfileCompleteness(
      BALANCED_INVESTOR_FIXTURE,
      3,
    );
    expect(readyWithHoldings.positionGuidanceReady).toBe(true);
  });

  it("minimumProfile does not require the loss-tolerance/profit-protection fields decision-ready needs", () => {
    const minimalOnly = buildPersonalInvestmentProfileFixture({
      goal: "BALANCED",
      activityStyle: "BALANCED_ACTIVITY",
      statedRiskLabel: "BALANCED",
    });
    expect(isMinimumProfile(minimalOnly)).toBe(true);
    expect(isDecisionReadyProfile(minimalOnly)).toBe(false);
  });

  it("regression: a profile shaped exactly like what the 5-step onboarding wizard now persists is decision-ready", () => {
    // Mirrors InvestmentSnapshotStep's handleContinue() exactly: goal via
    // saveInvestmentGoal, risk via saveRiskPreferences (statedRiskLabel
    // only), horizon+activityStyle+experienceLevel via
    // saveHorizonAndActivity, loss/profit via saveLossAndProfitPreferences,
    // then ReadyStep's completeInvestmentProfileReview() stamps completedAt.
    // Before the fix, onboarding never called saveInvestmentGoal/
    // saveLossAndProfitPreferences and hardcoded activityStyle to null, so
    // this exact shape used to fail isDecisionReadyProfile — which is what
    // made Radar show "Complete your investment profile" on every owned
    // position immediately after onboarding, even though the user had just
    // completed it.
    const onboardedProfile = buildPersonalInvestmentProfileFixture({
      goal: "BALANCED",
      experienceLevel: "INTERMEDIATE",
      statedRiskLabel: "BALANCED",
      investmentHorizon: "MEDIUM_TERM",
      activityStyle: "BALANCED_ACTIVITY",
      positionLossTolerance: "TOL_10",
      profitProtectionPreference: "BALANCED",
      completedAt: "2026-08-20T00:00:00.000Z",
    });

    expect(isDecisionReadyProfile(onboardedProfile)).toBe(true);
    expect(
      computePersonalInvestmentProfileCompleteness(onboardedProfile, 1).missingForDecisionReady,
    ).toEqual([]);
  });

  it("decision-ready requires investment_profile_completed_at even if every other field is filled", () => {
    const almostReady = buildPersonalInvestmentProfileFixture({
      goal: "BALANCED",
      activityStyle: "BALANCED_ACTIVITY",
      statedRiskLabel: "BALANCED",
      positionLossTolerance: "TOL_10",
      profitProtectionPreference: "BALANCED",
      completedAt: null,
    });
    expect(isDecisionReadyProfile(almostReady)).toBe(false);
    expect(
      computePersonalInvestmentProfileCompleteness(almostReady, 0).missingForDecisionReady,
    ).toContain("Time horizon confirmation");
  });
});
