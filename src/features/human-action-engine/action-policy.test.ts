import { describe, expect, it } from "vitest";
import { resolveOwnedAction, resolveUnownedAction } from "@/features/human-action-engine/action-policy";
import {
  buildDecisionProfile,
  buildPersonalContext,
  buildPersonalRelevance,
  buildPositionContext,
  buildSetupQuality,
  buildThesisContext,
  buildThesisHealth,
} from "@/features/human-action-engine/test-fixtures";
import { UNOWNED_ACTIONS, OWNED_ACTIONS } from "@/features/human-action-engine/types";

describe("resolveUnownedAction — structural gate", () => {
  it("never returns an owned-only action", () => {
    const outcome = resolveUnownedAction(buildThesisContext(), buildPersonalContext());
    expect(UNOWNED_ACTIONS.has(outcome.action)).toBe(true);
  });

  it("asset exclusion always wins, regardless of thesis quality", () => {
    const outcome = resolveUnownedAction(
      buildThesisContext(),
      buildPersonalContext({ assetExcluded: true }),
    );
    expect(outcome.action).toBe("STAY_AWAY");
    expect(outcome.reasons[0].category).toBe("ASSET_EXCLUDED");
  });

  it("does not require CONFIRMED lifecycle for ACTIVE users at CONFIRMING, if evidence otherwise clears the bar", () => {
    const outcome = resolveUnownedAction(
      buildThesisContext({ thesisLifecycleState: "CONFIRMING" }),
      buildPersonalContext({ decisionProfile: buildDecisionProfile({ activityStyle: "ACTIVE" }) }),
    );
    expect(outcome.action).toBe("CONSIDER_BUYING");
  });

  it("does NOT allow a LOW_ACTIVITY or BALANCED user to buy at CONFIRMING alone", () => {
    const balanced = resolveUnownedAction(
      buildThesisContext({ thesisLifecycleState: "CONFIRMING" }),
      buildPersonalContext(),
    );
    expect(balanced.action).not.toBe("CONSIDER_BUYING");
  });

  it("ACTIVE never bypasses a real evidence gate (agreement too low)", () => {
    const outcome = resolveUnownedAction(
      buildThesisContext({
        thesisLifecycleState: "CONFIRMING",
        health: buildThesisHealth({ agreement: { score: 30, band: "LOW", supportingFamilies: [], contradictingFamilies: [], mixedFamilies: [], neutralFamilies: [], unavailableFamilies: [], reasonCodes: [] } }),
      }),
      buildPersonalContext({ decisionProfile: buildDecisionProfile({ activityStyle: "ACTIVE" }) }),
    );
    expect(outcome.action).not.toBe("CONSIDER_BUYING");
  });

  it("capital known-false blocks CONSIDER_BUYING with WAIT, not STAY_AWAY", () => {
    const outcome = resolveUnownedAction(buildThesisContext(), buildPersonalContext({ hasDeployableCapital: false }));
    expect(outcome.action).toBe("WAIT");
    expect(outcome.reasons[0].category).toBe("CAPITAL_CONSTRAINT");
  });

  it("Fixture C — capital unknown (null) does NOT block CONSIDER_BUYING; never invents affordability, never blocks on a guess either", () => {
    const outcome = resolveUnownedAction(buildThesisContext(), buildPersonalContext({ hasDeployableCapital: null }));
    expect(outcome.action).toBe("CONSIDER_BUYING");
  });

  it("Fixture A — capital known and positive allows CONSIDER_BUYING (no position-sizing output, just feasibility)", () => {
    const outcome = resolveUnownedAction(buildThesisContext(), buildPersonalContext({ hasDeployableCapital: true }));
    expect(outcome.action).toBe("CONSIDER_BUYING");
  });

  it("hard-gated setup quality produces STAY_AWAY, not WAIT", () => {
    const outcome = resolveUnownedAction(
      buildThesisContext({ setupQuality: buildSetupQuality({ hardGateApplied: true, band: "IGNORE", score: 0 }) }),
      buildPersonalContext(),
    );
    expect(outcome.action).toBe("STAY_AWAY");
  });
});

describe("resolveOwnedAction — structural gate", () => {
  it("never returns an unowned-only action", () => {
    const outcome = resolveOwnedAction(buildThesisContext(), buildPersonalContext(), buildPositionContext());
    expect(OWNED_ACTIONS.has(outcome.action)).toBe(true);
  });

  it("over-concentration prevents CONSIDER_ADDING even with a VERY_STRONG improving thesis", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "IMPROVING" }) }),
      buildPersonalContext({ personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 30, riskAlignment: "ALIGNED" }) }),
      buildPositionContext({ portfolioWeightPercent: 30, unrealizedPLPercent: 2 }),
    );
    expect(outcome.action).not.toBe("CONSIDER_ADDING");
  });

  it("does not recommend adding simply because trend is stable, not improving", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "STABLE" }) }),
      buildPersonalContext({ personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }) }),
      buildPositionContext({ portfolioWeightPercent: 5, unrealizedPLPercent: 2 }),
    );
    expect(outcome.action).not.toBe("CONSIDER_ADDING");
  });

  it("Fixture E — no deployable capital blocks CONSIDER_ADDING, HOLD is used instead", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "IMPROVING" }) }),
      buildPersonalContext({
        personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
        hasDeployableCapital: false,
      }),
      buildPositionContext({ portfolioWeightPercent: 5, unrealizedPLPercent: 2 }),
    );
    expect(outcome.action).not.toBe("CONSIDER_ADDING");
    expect(outcome.action).toBe("HOLD");
  });

  it("Fixture D — capital known and positive allows CONSIDER_ADDING when every other gate clears", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "IMPROVING" }) }),
      buildPersonalContext({
        personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
        hasDeployableCapital: true,
      }),
      buildPositionContext({ portfolioWeightPercent: 5, unrealizedPLPercent: 2 }),
    );
    expect(outcome.action).toBe("CONSIDER_ADDING");
  });

  it("capital unknown (null) does NOT block CONSIDER_ADDING", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "IMPROVING" }) }),
      buildPersonalContext({
        personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
        hasDeployableCapital: null,
      }),
      buildPositionContext({ portfolioWeightPercent: 5, unrealizedPLPercent: 2 }),
    );
    expect(outcome.action).toBe("CONSIDER_ADDING");
  });

  it("Fixture F — a deteriorating owned position still reduces/sells regardless of capital status (capital never blocks an exit)", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "WEAK", trend: "DETERIORATING" }) }),
      buildPersonalContext({
        personalRelevance: buildPersonalRelevance({ isHeld: true, riskAlignment: "ALIGNED" }),
        hasDeployableCapital: null,
      }),
      buildPositionContext({ unrealizedPLPercent: -8 }),
    );
    expect(outcome.action).toBe("CONSIDER_SELLING");
  });

  it("owned + risk mismatch -> CONSIDER_REDUCING, never STAY_AWAY", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext(),
      buildPersonalContext({ personalRelevance: buildPersonalRelevance({ isHeld: true, riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }) }),
      buildPositionContext(),
    );
    expect(outcome.action).toBe("CONSIDER_REDUCING");
  });

  it("concentration alone (no other trigger) drives CONSIDER_REDUCING when over the user's ceiling", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "STRONG", trend: "STABLE" }) }),
      buildPersonalContext({
        decisionProfile: buildDecisionProfile({ concentrationTolerance: "SMALL_POSITIONS" }), // ceiling 12
        personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 25, riskAlignment: "ALIGNED" }),
      }),
      buildPositionContext({ portfolioWeightPercent: 25, unrealizedPLPercent: 1 }),
    );
    expect(outcome.action).toBe("CONSIDER_REDUCING");
  });
});

describe("hasNoMarketEvidence regression — PORTFOLIO_PERSONAL must never mask zero market evidence", () => {
  it("resolves NO_ACTION_NEEDED (not STAY_AWAY) when a real PersonalRelevanceAssessment is present but no market-truth family has any data", () => {
    // A real production record always attaches a PersonalRelevanceAssessment,
    // which always produces a PORTFOLIO_PERSONAL ownership item — V2.1's raw
    // `coverage.independentFamilyCount` would therefore never be 0 on a real
    // record even with zero market evidence, which is exactly the bug this
    // test pins: the health fixture below deliberately has ALL market-truth
    // agreement family lists empty (the honest "no market evidence" case)
    // while still representing what a real record would look like.
    const health = buildThesisHealth({
      state: "WEAK",
      agreement: {
        score: 0,
        band: "VERY_LOW",
        supportingFamilies: [],
        contradictingFamilies: [],
        mixedFamilies: [],
        neutralFamilies: [],
        unavailableFamilies: [
          "PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "VOLATILITY", "RELATIVE_STRENGTH", "SECTOR_PEER",
          "FUNDAMENTAL", "NEWS_CATALYST", "MACRO", "MARKET_REGIME", "HISTORICAL_BEHAVIOR",
        ],
        reasonCodes: [],
      },
      coverage: {
        availableFamilies: ["PORTFOLIO_PERSONAL"], // the ownership item alone — NOT zero, per the real bug
        supportiveFamilies: [],
        contradictoryFamilies: [],
        neutralFamilies: ["PORTFOLIO_PERSONAL"],
        unavailableFamilies: [
          "PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "VOLATILITY", "RELATIVE_STRENGTH", "SECTOR_PEER",
          "FUNDAMENTAL", "NEWS_CATALYST", "MACRO", "MARKET_REGIME", "HISTORICAL_BEHAVIOR",
        ],
        independentFamilyCount: 1, // NOT zero — the bug this regression test pins
        supportiveItemCount: 0,
        contradictoryItemCount: 0,
      },
    });
    const outcome = resolveUnownedAction(
      buildThesisContext({ health }),
      buildPersonalContext({ personalRelevance: buildPersonalRelevance({ isHeld: false }) }),
    );
    expect(outcome.action).toBe("NO_ACTION_NEEDED");
  });

  it("Production Semantic + Risk-Fit Cleanup V1 — CONSIDER_BUYING with unknown risk alignment gets precise asset-side copy, never the old blanket 'Your risk alignment...isn't fully known yet' line", () => {
    const outcome = resolveUnownedAction(
      buildThesisContext(),
      buildPersonalContext({
        personalRelevance: buildPersonalRelevance({ riskAlignment: "UNKNOWN", reasonCodes: ["risk:tier-unknown"] }),
      }),
    );
    expect(outcome.action).toBe("CONSIDER_BUYING");
    const riskReason = outcome.reasons.find((r) => r.category === "RISK_MISMATCH");
    expect(riskReason?.text).toContain("Wavjor hasn't classified this asset's risk category yet");
    expect(riskReason?.text).not.toMatch(/^Your risk alignment/);
  });
});
