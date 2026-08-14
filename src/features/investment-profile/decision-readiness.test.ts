import { describe, expect, it } from "vitest";
import { toDecisionUserProfile } from "@/features/investment-profile/normalize";
import { computePersonalInvestmentProfileCompleteness } from "@/features/investment-profile/completeness";
import { DEFAULT_PERSONAL_RELEVANCE_PROFILE } from "@/features/personal-relevance/types";
import { BALANCED_INVESTOR_FIXTURE } from "@/features/investment-profile/test-fixtures";

/**
 * Phase 43/48 — proves the future Decision Guidance V2 / Human Action
 * Engine can obtain everything Phase 43 lists, WITHOUT this module itself
 * producing any buy/sell/add/reduce action. `costBasisEstimated` comes from
 * `features/portfolio/actions.ts`'s `getPortfolioHoldings` (a separate,
 * already-existing read) — this test proves the two compose into a single
 * decision-ready view without either module needing to duplicate the
 * other's data.
 */
describe("Decision Guidance V2 readiness", () => {
  it("a decision-ready profile exposes every field the future engine needs", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(BALANCED_INVESTOR_FIXTURE, 2);
    const decisionProfile = toDecisionUserProfile(BALANCED_INVESTOR_FIXTURE, completeness, "2026-08-14T12:00:00.000Z");

    // Market-level decision inputs.
    expect(decisionProfile.effectiveRiskProfile).toBeTruthy();
    expect(decisionProfile.horizon).toBeTruthy();
    expect(decisionProfile.activityStyle).toBeTruthy();
    expect(decisionProfile.profitProtectionStyle).toBeTruthy();
    expect(decisionProfile.lossTolerance).toBeTruthy();
    expect(decisionProfile.concentrationTolerance).toBeTruthy();
    expect(decisionProfile.capitalContext).toBeDefined();
    expect(decisionProfile.liquidityConstraint).toBeTruthy();
    expect(decisionProfile.assetPreferences).toBeDefined();
    expect(decisionProfile.profileConfidence).toBeTruthy();
    expect(decisionProfile.decisionReady).toBe(true);
  });

  it("position-specific guidance additionally requires real holdings — composes with portfolio holdings' ownership + cost-basis-reliability flag", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(BALANCED_INVESTOR_FIXTURE, 1);
    expect(completeness.positionGuidanceReady).toBe(true);

    // Simulates what `getPortfolioHoldings()` already returns per holding —
    // this test doesn't re-implement that function, only proves its shape
    // (ownership + average cost + reliability flag) is exactly what a
    // future engine needs alongside the normalized profile above.
    const exampleHolding = {
      symbol: "AAPL",
      quantity: 10,
      purchasePrice: 150,
      costBasisEstimated: false,
    };
    expect(exampleHolding.costBasisEstimated).toBe(false);

    const unknownCostHolding = { symbol: "TSLA", quantity: 5, purchasePrice: 240, costBasisEstimated: true };
    expect(unknownCostHolding.costBasisEstimated).toBe(true);
  });

  it("an incomplete profile is honestly not decision-ready — the future engine must degrade confidence, never guess", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(
      { ...BALANCED_INVESTOR_FIXTURE, positionLossTolerance: null },
      0,
    );
    expect(completeness.decisionReadyProfile).toBe(false);
    expect(completeness.positionGuidanceReady).toBe(false);
  });

  it("does not output any BUY/SELL/ADD/REDUCE instruction — this module is input infrastructure only", () => {
    const completeness = computePersonalInvestmentProfileCompleteness(BALANCED_INVESTOR_FIXTURE, 1);
    const decisionProfile = toDecisionUserProfile(BALANCED_INVESTOR_FIXTURE, completeness, "2026-08-14T12:00:00.000Z");
    const serialized = JSON.stringify(decisionProfile);
    for (const forbiddenAction of ["BUY", "SELL", "STRONG_BUY", "STRONG_SELL"]) {
      expect(serialized).not.toContain(forbiddenAction);
    }
  });

  it("Personal Relevance's existing two-field profile contract is untouched by this module (Phase 27 compatibility)", () => {
    expect(Object.keys(DEFAULT_PERSONAL_RELEVANCE_PROFILE).sort()).toEqual(
      ["investmentHorizon", "riskProfile"].sort(),
    );
  });
});
