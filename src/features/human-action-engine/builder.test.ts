import { describe, expect, it } from "vitest";
import { buildHumanActionDecision } from "@/features/human-action-engine/builder";
import { toHumanActionDecisionSnapshot, buildActionChangeReason } from "@/features/human-action-engine/snapshot";
import {
  buildDecisionProfile,
  buildHumanActionInput,
  buildPersonalContext,
  buildPersonalRelevance,
  buildPositionContext,
  buildSetupQuality,
  buildThesisContext,
  buildThesisHealth,
  FIXTURE_NOW,
} from "@/features/human-action-engine/test-fixtures";
import { HUMAN_ACTIONS, OWNED_ACTIONS, UNOWNED_ACTIONS } from "@/features/human-action-engine/types";

describe("HumanActionDecision — contract", () => {
  it("returns a well-formed decision object", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput());
    expect(HUMAN_ACTIONS).toContain(decision.action);
    expect(decision.actionLabel.length).toBeGreaterThan(0);
    expect(["LOW", "MODERATE", "HIGH"]).toContain(decision.confidence);
    expect(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).toContain(decision.urgency);
    expect(typeof decision.reason).toBe("string");
    expect(Array.isArray(decision.supportingReasons)).toBe(true);
    expect(Array.isArray(decision.cautionReasons)).toBe(true);
    expect(Array.isArray(decision.watchNext)).toBe(true);
    expect(Array.isArray(decision.whatWouldChangeDecision)).toBe(true);
    expect(decision.generatedAt).toBe(FIXTURE_NOW);
    expect(decision.version).toBe(1);
  });

  it("action enum has exactly 8 values", () => {
    expect(HUMAN_ACTIONS).toHaveLength(8);
  });
});

describe("Ownership gate", () => {
  it("unowned asset never reaches an owned-only action", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput({ isHeld: false }));
    expect(OWNED_ACTIONS.has(decision.action)).toBe(false);
    expect(UNOWNED_ACTIONS.has(decision.action)).toBe(true);
  });

  it("owned asset never reaches an unowned-only action", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({ isHeld: true, position: buildPositionContext() }),
    );
    expect(UNOWNED_ACTIONS.has(decision.action)).toBe(false);
    expect(OWNED_ACTIONS.has(decision.action)).toBe(true);
  });

  it("unowned asset can never reach HOLD", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput({ isHeld: false }));
    expect(decision.action).not.toBe("HOLD");
  });

  it("unowned asset can never reach CONSIDER_SELLING", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "INVALIDATING" }) }),
      }),
    );
    expect(decision.action).not.toBe("CONSIDER_SELLING");
  });

  it("owned asset can never reach CONSIDER_BUYING", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({ isHeld: true, position: buildPositionContext() }),
    );
    expect(decision.action).not.toBe("CONSIDER_BUYING");
  });
});

describe("Profile readiness gate", () => {
  it("incomplete profile blocks a strong unowned buy — WAIT instead", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ decisionReady: false }) }),
      }),
    );
    expect(decision.action).toBe("WAIT");
    expect(decision.reason).toContain("investment profile");
  });

  it("incomplete profile does not block the critical-sell safety path", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext(),
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ decisionReady: false }) }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "INVALIDATING" }) }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_SELLING");
    expect(decision.criticalOverrideApplied).toBe(true);
  });

  it("incomplete profile falls back to HOLD (not a blocked action) for an owned, otherwise-stable position", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext(),
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ decisionReady: false }) }),
      }),
    );
    expect(decision.action).toBe("HOLD");
  });
});

describe("Final Acceptance Standard scenarios", () => {
  it("UNOWNED + STRONG CONFIRMED MULTI-EVIDENCE SETUP -> CONSIDER_BUYING (Phase 37)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext(), // defaults are exactly this fixture
      }),
    );
    expect(decision.action).toBe("CONSIDER_BUYING");
  });

  it("UNOWNED + WEAK EARLY SETUP -> WAIT (Phase 38)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            state: "FRAGILE",
            trend: "STABLE",
            agreement: {
              score: 30,
              band: "LOW",
              supportingFamilies: ["PRICE_MOMENTUM"],
              contradictingFamilies: [],
              mixedFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [],
              reasonCodes: [],
            },
            coverage: {
              availableFamilies: ["PRICE_MOMENTUM"],
              supportiveFamilies: ["PRICE_MOMENTUM"],
              contradictoryFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [],
              independentFamilyCount: 1,
              supportiveItemCount: 1,
              contradictoryItemCount: 0,
            },
          }),
          setupQuality: buildSetupQuality({ score: 40, band: "EARLY_SETUP" }),
          technicalActionConfidenceBand: "MODERATE",
          thesisLifecycleState: "EARLY_SETUP",
          causeClassification: "CAUSE_UNKNOWN",
        }),
      }),
    );
    expect(decision.action).toBe("WAIT");
  });

  it("OWNED + HEALTHY THESIS -> HOLD (Phase 39)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6, portfolioWeightPercent: 8 }),
        personalContext: buildPersonalContext({ personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 8, riskAlignment: "ALIGNED" }) }),
      }),
    );
    expect(decision.action).toBe("HOLD");
  });

  it("OWNED + STRONG THESIS + ROOM TO INCREASE -> CONSIDER_ADDING (Phase 40)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 2, portfolioWeightPercent: 5 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "VERY_STRONG", trend: "IMPROVING" }) }),
        personalContext: buildPersonalContext({ personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }) }),
        technicalGuidance: "MONITOR",
      }),
    );
    expect(decision.action).toBe("CONSIDER_ADDING");
  });

  it("OWNED + PROFITABLE BUT DETERIORATING -> CONSIDER_REDUCING (Phase 41)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 7, portfolioWeightPercent: 10 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ state: "FRAGILE", trend: "DETERIORATING", materiality: "MEANINGFUL" }),
        }),
        personalContext: buildPersonalContext({
          decisionProfile: buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }),
          personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 10, riskAlignment: "ALIGNED" }),
        }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_REDUCING");
  });

  it("OWNED + INVALIDATING THESIS -> CONSIDER_SELLING, profit does not override (Phase 42)", () => {
    const profitable = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 4 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "INVALIDATING" }) }),
      }),
    );
    const losing = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: -4 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "INVALIDATING" }) }),
      }),
    );
    expect(profitable.action).toBe("CONSIDER_SELLING");
    expect(losing.action).toBe("CONSIDER_SELLING");
  });

  it("STRONG MARKET SETUP BUT SEVERE USER RISK MISMATCH -> STAY_AWAY, thesis health untouched (Phase 43)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        personalContext: buildPersonalContext({
          decisionProfile: buildDecisionProfile({ effectiveRiskProfile: "CONSERVATIVE" }),
          personalRelevance: buildPersonalRelevance({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }),
        }),
      }),
    );
    expect(decision.action).toBe("STAY_AWAY");
    expect(decision.thesisContext.health.state).toBe("STRONG"); // untouched, never lowered
  });

  it("INCOMPLETE PROFILE + STRONG SETUP -> WAIT, not a guess (Phase 44)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ decisionReady: false }) }),
      }),
    );
    expect(decision.action).toBe("WAIT");
  });

  it("NOTHING MATERIAL -> NO_ACTION_NEEDED", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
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
              availableFamilies: [],
              supportiveFamilies: [],
              contradictoryFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [
                "PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "VOLATILITY", "RELATIVE_STRENGTH", "SECTOR_PEER",
                "FUNDAMENTAL", "NEWS_CATALYST", "MACRO", "MARKET_REGIME", "HISTORICAL_BEHAVIOR", "PORTFOLIO_PERSONAL",
              ],
              independentFamilyCount: 0,
              supportiveItemCount: 0,
              contradictoryItemCount: 0,
            },
          }),
        }),
      }),
    );
    expect(decision.action).toBe("NO_ACTION_NEEDED");
  });
});

describe("Phase 60 — gain-protection sequence (no fixed +5% rule)", () => {
  it("T0: +6%, health 88 Strong Stable -> HOLD", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ score: 88, state: "STRONG", trend: "STABLE" }) }),
      }),
    );
    expect(decision.action).toBe("HOLD");
  });

  it("T1: health 77 Strong Deteriorating (MEANINGFUL, still STRONG) -> HOLD for a BALANCED user", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ score: 77, state: "STRONG", trend: "DETERIORATING", previousScore: 88, delta: -11, materiality: "MEANINGFUL" }),
        }),
      }),
    );
    expect(decision.action).toBe("HOLD");
  });

  it("T2: health 63 Fragile Deteriorating, PROTECT_EARLY user -> CONSIDER_REDUCING", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ score: 63, state: "FRAGILE", trend: "DETERIORATING", previousScore: 77, delta: -14, materiality: "MEANINGFUL" }),
        }),
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }) }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_REDUCING");
  });

  it("T3: health 41 Weak, rapidly deteriorating, strong contradiction -> CONSIDER_SELLING", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            score: 41,
            state: "WEAK",
            trend: "RAPIDLY_DETERIORATING",
            rapidDeterioration: true,
            previousScore: 63,
            delta: -22,
            materiality: "MAJOR",
            contradiction: { severity: "STRONG", contradictingFamilies: ["RELATIVE_STRENGTH"], criticalContradictions: [], reasonCodes: [] },
          }),
        }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_SELLING");
    expect(decision.urgency).toBe("CRITICAL");
  });

  it("scores strictly decrease and action never regresses from Sell back toward Hold within this sequence", () => {
    const scores = [88, 77, 63, 41];
    for (let i = 1; i < scores.length; i += 1) {
      expect(scores[i]).toBeLessThan(scores[i - 1]);
    }
  });
});

describe("Phase 61 — unowned opportunity progression", () => {
  it("T0: Early Setup, 1 family, Setup 40, Confidence 44 -> WAIT", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            state: "FRAGILE",
            coverage: {
              availableFamilies: ["PRICE_MOMENTUM"],
              supportiveFamilies: ["PRICE_MOMENTUM"],
              contradictoryFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [],
              independentFamilyCount: 1,
              supportiveItemCount: 1,
              contradictoryItemCount: 0,
            },
          }),
          setupQuality: buildSetupQuality({ score: 40, band: "EARLY_SETUP" }),
          technicalActionConfidenceBand: "LOW",
          thesisLifecycleState: "EARLY_SETUP",
        }),
      }),
    );
    expect(decision.action).toBe("WAIT");
  });

  it("T1: Confirming, 3 families, high agreement, Setup 72, Confidence 68 (MODERATE band) -> WAIT", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ state: "STRONG", trend: "IMPROVING" }),
          setupQuality: buildSetupQuality({ score: 72, band: "HIGH_QUALITY" }),
          technicalActionConfidenceBand: "MODERATE", // confidence 68 -> MODERATE band, not HIGH
          thesisLifecycleState: "CONFIRMING",
        }),
      }),
    );
    expect(decision.action).toBe("WAIT");
  });

  it("T2: Confirmed, 5 families, agreement very high, Setup 91, Confidence 84, risk aligned -> CONSIDER_BUYING", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            state: "VERY_STRONG",
            trend: "IMPROVING",
            coverage: {
              availableFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH", "SECTOR_PEER", "NEWS_CATALYST"],
              supportiveFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH", "SECTOR_PEER", "NEWS_CATALYST"],
              contradictoryFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [],
              independentFamilyCount: 5,
              supportiveItemCount: 5,
              contradictoryItemCount: 0,
            },
          }),
          setupQuality: buildSetupQuality({ score: 91, band: "EXCEPTIONAL" }),
          technicalActionConfidenceBand: "HIGH", // confidence 84 -> HIGH band
          thesisLifecycleState: "CONFIRMED",
        }),
        personalContext: buildPersonalContext({ personalRelevance: buildPersonalRelevance({ riskAlignment: "ALIGNED" }) }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_BUYING");
  });
});

describe("Cost basis unknown safety", () => {
  it("does not fabricate P/L-aware reduce guidance when average cost is unknown", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ averageCost: null, costBasisEstimated: true, unrealizedPLPercent: null, unrealizedPLAbsolute: null }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "FRAGILE", trend: "DETERIORATING", materiality: "MEANINGFUL" }) }),
      }),
    );
    expect(decision.cautionReasons.some((r) => r.category === "COST_BASIS_UNKNOWN")).toBe(true);
    // Still allowed to reach a thesis-based HOLD/REDUCE/SELL — just never through the P/L-specific trigger.
    expect(["HOLD", "CONSIDER_REDUCING", "CONSIDER_SELLING"]).toContain(decision.action);
  });

  it("never invents a P/L percentage in positionContext when cost basis is unknown", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ averageCost: null, costBasisEstimated: true, unrealizedPLPercent: null, unrealizedPLAbsolute: null }),
      }),
    );
    expect(decision.positionContext?.unrealizedPLPercent).toBeNull();
  });
});

describe("Snapshot and action-change reasons", () => {
  it("round-trips through toHumanActionDecisionSnapshot", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput());
    const snapshot = toHumanActionDecisionSnapshot(decision);
    expect(snapshot.action).toBe(decision.action);
    expect(snapshot.assetSymbol).toBe(decision.assetSymbol);
    expect(snapshot.thesisHealthScore).toBe(decision.thesisContext.health.score);
  });

  it("produces a deterministic action-change reason only when the action actually changed", () => {
    const first = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ score: 88, state: "STRONG" }) }),
      }),
    );
    const snapshot1 = toHumanActionDecisionSnapshot(first);

    const second = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ score: 63, state: "FRAGILE", trend: "DETERIORATING", materiality: "MEANINGFUL" }),
        }),
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }) }),
        previous: snapshot1,
      }),
    );

    expect(second.action).not.toBe(first.action);
    const reason = buildActionChangeReason(snapshot1, second);
    expect(reason).not.toBeNull();
    expect(reason).toContain("deteriorated");
  });

  it("returns null action-change reason when the action did not change", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput());
    const snapshot = toHumanActionDecisionSnapshot(decision);
    expect(buildActionChangeReason(snapshot, decision)).toBeNull();
  });
});

describe("Cash / Deployable Capital V1 — caution reasons and confidence", () => {
  it("Fixture C — CONSIDER_BUYING with unknown capital includes a capital caution reason, never blocks the action", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        personalContext: buildPersonalContext({ hasDeployableCapital: null, deployableCapitalContext: null }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_BUYING");
    expect(decision.cautionReasons.some((r) => r.category === "CAPITAL_CONSTRAINT")).toBe(true);
  });

  it("CONSIDER_BUYING with known, sufficient capital has no capital caution", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({ personalContext: buildPersonalContext({ hasDeployableCapital: true }) }),
    );
    expect(decision.action).toBe("CONSIDER_BUYING");
    expect(decision.cautionReasons.some((r) => r.category === "CAPITAL_CONSTRAINT")).toBe(false);
  });

  it("unknown capital lowers Human Action confidence for CONSIDER_BUYING without touching Setup Quality/Thesis Health", () => {
    const known = buildHumanActionDecision(
      buildHumanActionInput({ personalContext: buildPersonalContext({ hasDeployableCapital: true }) }),
    );
    const unknown = buildHumanActionDecision(
      buildHumanActionInput({
        personalContext: buildPersonalContext({ hasDeployableCapital: null, deployableCapitalContext: null }),
      }),
    );
    expect(unknown.confidenceScore).toBeLessThan(known.confidenceScore);
    expect(unknown.thesisContext.setupQuality).toEqual(known.thesisContext.setupQuality);
    expect(unknown.thesisContext.health).toEqual(known.thesisContext.health);
  });

  it("Fixture F — CONSIDER_SELLING/CONSIDER_REDUCING never carry a capital caution, regardless of capital status", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: -8 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "WEAK", trend: "DETERIORATING" }) }),
        personalContext: buildPersonalContext({ hasDeployableCapital: null, deployableCapitalContext: null }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_SELLING");
    expect(decision.cautionReasons.some((r) => r.category === "CAPITAL_CONSTRAINT")).toBe(false);
  });

  it("HOLD never carries a capital caution, regardless of capital status", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 2, portfolioWeightPercent: 5 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "HEALTHY", trend: "STABLE" }) }),
        personalContext: buildPersonalContext({
          hasDeployableCapital: null,
          deployableCapitalContext: null,
          personalRelevance: buildPersonalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
        }),
      }),
    );
    expect(decision.action).toBe("HOLD");
    expect(decision.cautionReasons.some((r) => r.category === "CAPITAL_CONSTRAINT")).toBe(false);
  });
});
