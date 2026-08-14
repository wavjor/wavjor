import { describe, expect, it } from "vitest";
import { buildHumanActionDecision } from "@/features/human-action-engine/builder";
import {
  buildDecisionProfile,
  buildHumanActionInput,
  buildPositionContext,
  buildThesisContext,
  buildThesisHealth,
} from "@/features/human-action-engine/test-fixtures";
import type { HumanActionDecision, HumanActionDecisionSnapshot } from "@/features/human-action-engine/types";
import { buildDecisionSnapshot, toHumanActionSnapshot } from "@/features/decision-tracking/snapshot-builder";
import { compareDecisionSnapshots } from "@/features/decision-tracking/transition";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";

/**
 * Position Protection & Decision Tracking V1 Phase 49/50/51 — the task's
 * own named CORE ACCEPTANCE TESTS, run against the REAL composed pipeline
 * (`action-policy.ts` -> `profit-loss-protection.ts` -> `stability.ts` ->
 * `builder.ts` -> `snapshot-builder.ts` -> `transition.ts` — every module
 * this phase touches or owns). `ThesisHealth` itself is supplied as a
 * controlled fixture input rather than derived from raw evidence — that is
 * the correct test boundary: Evidence Engine V2.2's evidence-to-score
 * arithmetic is a FROZEN, separately-tested module this task explicitly
 * must not recompute (`human-action-engine`'s own doc comment: "never a
 * second scoring pass over raw evidence"). What this test proves is that
 * DECISION TRACKING reacts correctly to a real health/trend/materiality
 * trajectory end to end, ticking through the exact `DecisionSnapshot`
 * persistence + `DecisionTransition` comparison boundary production uses.
 *
 * `score` bands are the REAL `STATE_BANDS` from `thesis-health.ts`
 * (VERY_STRONG >= 85, STRONG >= 70, HEALTHY >= 50, FRAGILE >= 30, WEAK
 * below) — the task spec's own T2/T3 prose labels ("63 FRAGILE", "41
 * WEAK") are illustrative, not literal; this test uses the real bands
 * (63 -> HEALTHY, which is exactly PROTECT_EARLY's own
 * `reduceTriggerHealthFloor`, so the reduce trigger still fires at the
 * intended moment).
 */

const USER_ID = "00000000-0000-0000-0000-00000000000a";
const SYMBOL = "TSLA";

function tick(previousSnapshot: DecisionSnapshot | null, observedAt: string, decision: HumanActionDecision): DecisionSnapshot {
  return buildDecisionSnapshot({
    userId: USER_ID,
    decision,
    previous: previousSnapshot,
    profile: decision.personalContext.decisionProfile,
    observedAt,
  });
}

function previousOf(snapshot: DecisionSnapshot | null): HumanActionDecisionSnapshot | null {
  return snapshot ? toHumanActionSnapshot(snapshot) : null;
}

describe("Phase 49 — CORE TEST: profit protection lifecycle (T0 -> T3)", () => {
  it("HOLD -> HOLD (no spam) -> CONSIDER_REDUCING -> CONSIDER_SELLING, each transition correctly classified", () => {
    const protectEarlyProfile = buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" });
    const personalContext = { personalRelevance: null, decisionProfile: protectEarlyProfile, hasDeployableCapital: true, assetExcluded: false };

    // T0 — +6% profit, Strong/Stable thesis -> HOLD (baseline, no transition).
    const t0Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6, unrealizedPLAbsolute: 60 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ score: 88, state: "STRONG", trend: "STABLE" }) }),
        personalContext,
        previous: null,
      }),
    );
    expect(t0Decision.action).toBe("HOLD");
    const t0 = tick(null, "2026-08-14T09:00:00.000Z", t0Decision);
    const t0Transition = compareDecisionSnapshots({ previous: null, current: t0, decision: t0Decision });
    expect(t0Transition.material).toBe(false);
    expect(t0Transition.reasonCodes).toEqual(["INITIAL_STATE"]);

    // T1 — +6.4%, Strong/Deteriorating (MEANINGFUL, still above the reduce
    // floor) -> stays HOLD, no fake event (Phase 9).
    const t1Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6.4, unrealizedPLAbsolute: 64 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ score: 77, state: "STRONG", trend: "DETERIORATING", previousScore: 88, delta: -11, materiality: "MEANINGFUL" }),
        }),
        personalContext,
        previous: previousOf(t0),
      }),
    );
    expect(t1Decision.action).toBe("HOLD");
    const t1 = tick(t0, "2026-08-14T09:30:00.000Z", t1Decision);
    const t0t1Transition = compareDecisionSnapshots({ previous: t0, current: t1, decision: t1Decision });
    expect(t0t1Transition.material).toBe(false);
    expect(t1.version).toBe(2);

    // T2 — +7%, Healthy/Deteriorating crosses PROTECT_EARLY's reduce floor
    // -> CONSIDER_REDUCING (material, HIGH severity).
    const t2Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 7, unrealizedPLAbsolute: 70 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ score: 63, state: "HEALTHY", trend: "DETERIORATING", previousScore: 77, delta: -14, materiality: "MEANINGFUL" }),
        }),
        personalContext,
        previous: previousOf(t1),
      }),
    );
    expect(t2Decision.action).toBe("CONSIDER_REDUCING");
    const t2 = tick(t1, "2026-08-14T10:00:00.000Z", t2Decision);
    const t1t2Transition = compareDecisionSnapshots({ previous: t1, current: t2, decision: t2Decision });
    expect(t1t2Transition.material).toBe(true);
    expect(t1t2Transition.from).toBe("HOLD");
    expect(t1t2Transition.to).toBe("CONSIDER_REDUCING");
    expect(t1t2Transition.severity).toBe("HIGH");
    expect(t1t2Transition.reasonCodes).toContain("PROFIT_PROTECTION");
    expect(t1t2Transition.reasonCodes).toContain("THESIS_HEALTH_DETERIORATED");
    expect(t1t2Transition.explanation.length).toBeGreaterThan(0);

    // T3 — thesis breaks down (WEAK/rapid deterioration, critical override)
    // -> CONSIDER_SELLING (material, CRITICAL severity).
    const t3Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 5.8, unrealizedPLAbsolute: 58 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            score: 25,
            state: "WEAK",
            trend: "RAPIDLY_DETERIORATING",
            previousScore: 63,
            delta: -38,
            materiality: "MAJOR",
            rapidDeterioration: true,
          }),
        }),
        personalContext,
        previous: previousOf(t2),
      }),
    );
    expect(t3Decision.action).toBe("CONSIDER_SELLING");
    expect(t3Decision.criticalOverrideApplied).toBe(true);
    const t3 = tick(t2, "2026-08-14T10:30:00.000Z", t3Decision);
    const t2t3Transition = compareDecisionSnapshots({ previous: t2, current: t3, decision: t3Decision });
    expect(t2t3Transition.material).toBe(true);
    expect(t2t3Transition.from).toBe("CONSIDER_REDUCING");
    expect(t2t3Transition.to).toBe("CONSIDER_SELLING");
    expect(t2t3Transition.severity).toBe("CRITICAL");
    expect(t2t3Transition.criticalOverride).toBe(true);
  });
});

describe("Phase 50 — CORE TEST: recovery (CONSIDER_REDUCING -> HOLD)", () => {
  it("evidence recovers (Healthy/Deteriorating -> Healthy/Improving) -> HOLD, THESIS_RECOVERY reason", () => {
    const profile = buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" });
    const personalContext = { personalRelevance: null, decisionProfile: profile, hasDeployableCapital: true, assetExcluded: false };

    const reducingDecision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 3, unrealizedPLAbsolute: 30 }),
        thesisContext: buildThesisContext({ health: buildThesisHealth({ score: 61, state: "HEALTHY", trend: "DETERIORATING" }) }),
        personalContext,
        previous: null,
      }),
    );
    expect(reducingDecision.action).toBe("CONSIDER_REDUCING");
    const reducingSnapshot = tick(null, "2026-08-14T11:00:00.000Z", reducingDecision);

    const recoveredDecision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 4, unrealizedPLAbsolute: 40 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ score: 76, state: "HEALTHY", trend: "IMPROVING", previousScore: 61, delta: 15, materiality: "MEANINGFUL" }),
        }),
        personalContext,
        previous: previousOf(reducingSnapshot),
      }),
    );
    expect(recoveredDecision.action).toBe("HOLD");
    const recoveredSnapshot = tick(reducingSnapshot, "2026-08-14T12:00:00.000Z", recoveredDecision);
    const transition = compareDecisionSnapshots({ previous: reducingSnapshot, current: recoveredSnapshot, decision: recoveredDecision });

    expect(transition.material).toBe(true);
    expect(transition.from).toBe("CONSIDER_REDUCING");
    expect(transition.to).toBe("HOLD");
    expect(transition.recovery).toBe(true);
    expect(transition.severity).toBe("HIGH");
    expect(transition.reasonCodes).toContain("THESIS_RECOVERY");
    expect(transition.reasonCodes).toContain("THESIS_HEALTH_IMPROVED");
  });
});

describe("Phase 51 — CORE TEST: opportunity progression (WAIT -> WAIT -> CONSIDER_BUYING)", () => {
  it("persists exactly ONE material transition across the whole three-tick sequence, never one per intermediate tick", () => {
    const profile = buildDecisionProfile({ activityStyle: "BALANCED_ACTIVITY" });
    const personalContext = { personalRelevance: null, decisionProfile: profile, hasDeployableCapital: true, assetExcluded: false };

    // T0 — one evidence family, WAIT.
    const t0Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            score: 40,
            agreement: {
              score: 40,
              band: "LOW",
              supportingFamilies: ["PRICE_MOMENTUM"],
              contradictingFamilies: [],
              mixedFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [],
              reasonCodes: [],
            },
          }),
          thesisLifecycleState: "EARLY_SETUP",
        }),
        personalContext,
        previous: null,
      }),
    );
    expect(t0Decision.action).toBe("WAIT");
    const t0 = tick(null, "2026-08-14T09:00:00.000Z", t0Decision);

    // T1 — three families now, still not enough to qualify. Still WAIT.
    const t1Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: false,
        thesisContext: buildThesisContext({
          health: buildThesisHealth({
            score: 55,
            agreement: {
              score: 55,
              band: "MIXED",
              supportingFamilies: ["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH"],
              contradictingFamilies: [],
              mixedFamilies: [],
              neutralFamilies: [],
              unavailableFamilies: [],
              reasonCodes: [],
            },
          }),
          thesisLifecycleState: "CONFIRMING",
        }),
        personalContext,
        previous: previousOf(t0),
      }),
    );
    expect(t1Decision.action).toBe("WAIT");
    const t1 = tick(t0, "2026-08-14T09:20:00.000Z", t1Decision);
    const t0t1 = compareDecisionSnapshots({ previous: t0, current: t1, decision: t1Decision });
    expect(t0t1.material).toBe(false);

    // T2 — confirmed, high agreement, high technical confidence: the
    // module's own default fixture (STRONG/STABLE, VERY_HIGH agreement,
    // CONFIRMED, HIGH confidence) clears the real CONSIDER_BUYING gate.
    const t2Decision = buildHumanActionDecision(
      buildHumanActionInput({
        assetSymbol: SYMBOL,
        isHeld: false,
        personalContext,
        previous: previousOf(t1),
      }),
    );
    expect(t2Decision.action).toBe("CONSIDER_BUYING");
    const t2 = tick(t1, "2026-08-14T09:40:00.000Z", t2Decision);
    const t1t2 = compareDecisionSnapshots({ previous: t1, current: t2, decision: t2Decision });
    expect(t1t2.material).toBe(true);
    expect(t1t2.from).toBe("WAIT");
    expect(t1t2.to).toBe("CONSIDER_BUYING");
    expect(t1t2.severity).toBe("HIGH");

    const materialCount = [t0t1, t1t2].filter((transition) => transition.material).length;
    expect(materialCount).toBe(1);
  });
});
