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

  it("no deployable capital blocks CONSIDER_ADDING", () => {
    const outcome = resolveOwnedAction(
      buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "IMPROVING" }) }),
      buildPersonalContext({
        personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
        hasDeployableCapital: false,
      }),
      buildPositionContext({ portfolioWeightPercent: 5, unrealizedPLPercent: 2 }),
    );
    expect(outcome.action).not.toBe("CONSIDER_ADDING");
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
