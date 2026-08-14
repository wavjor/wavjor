import { describe, expect, it } from "vitest";
import { compareDecisionSnapshots } from "@/features/decision-tracking/transition";
import { buildDecisionSnapshotFixture, buildDecision, FIXTURE_USER_ID } from "@/features/decision-tracking/test-fixtures";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";

function withAction(action: DecisionSnapshot["action"], overrides: Partial<DecisionSnapshot> = {}) {
  return buildDecisionSnapshotFixture({ action, version: 1, ...overrides });
}

describe("compareDecisionSnapshots — Phase 8 first-evaluation safety", () => {
  it("never fabricates deterioration when there is no previous snapshot", () => {
    const current = withAction("HOLD", { thesisHealthState: "FRAGILE", version: 1 });
    const transition = compareDecisionSnapshots({
      previous: null,
      current,
      decision: buildDecision(),
    });
    expect(transition.from).toBeNull();
    expect(transition.changed).toBe(false);
    expect(transition.material).toBe(false);
    expect(transition.reasonCodes).toEqual(["INITIAL_STATE"]);
    expect(transition.explanation).not.toMatch(/deteriorat/i);
    expect(transition.explanation).toMatch(/fragile/i);
  });
});

describe("compareDecisionSnapshots — Phase 9/40 no-op suppression", () => {
  it("HOLD -> HOLD produces no material transition even if confidence/health details shifted", () => {
    const previous = withAction("HOLD", { version: 1, thesisHealthScore: 79 });
    const current = withAction("HOLD", { version: 2, thesisHealthScore: 81 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.changed).toBe(false);
    expect(transition.material).toBe(false);
    expect(transition.reasonCodes).toEqual(["STABLE_NO_CHANGE"]);
  });

  it("WAIT -> WAIT produces no material transition even as coverage grows", () => {
    const previous = withAction("WAIT", { version: 1, evidenceCoverageFamilyCount: 1 });
    const current = withAction("WAIT", { version: 2, evidenceCoverageFamilyCount: 3 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.material).toBe(false);
  });
});

describe("compareDecisionSnapshots — Cash / Deployable Capital V1 Phase 32/33/34", () => {
  it("Fixture G — WAIT -> CONSIDER_BUYING driven purely by capital becoming available carries DEPLOYABLE_CAPITAL_AVAILABLE, not a market-evidence code", () => {
    const previous = withAction("WAIT", { version: 1, hasDeployableCapital: null, thesisHealthScore: 70 });
    const current = withAction("CONSIDER_BUYING", { version: 2, hasDeployableCapital: true, thesisHealthScore: 70 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.material).toBe(true);
    expect(transition.reasonCodes).toContain("DEPLOYABLE_CAPITAL_AVAILABLE");
    expect(transition.reasonCodes).not.toContain("THESIS_HEALTH_IMPROVED");
  });

  it("Fixture H — CONSIDER_BUYING -> WAIT driven purely by capital becoming unavailable carries DEPLOYABLE_CAPITAL_UNAVAILABLE, never 'confirmation weakened'", () => {
    const previous = withAction("CONSIDER_BUYING", { version: 1, hasDeployableCapital: true, thesisHealthScore: 70 });
    const current = withAction("WAIT", { version: 2, hasDeployableCapital: false, thesisHealthScore: 70 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.material).toBe(true);
    expect(transition.reasonCodes).toContain("DEPLOYABLE_CAPITAL_UNAVAILABLE");
    expect(transition.reasonCodes).not.toContain("THESIS_HEALTH_DETERIORATED");
  });

  it("a transition to unknown capital status carries DEPLOYABLE_CAPITAL_UNKNOWN", () => {
    const previous = withAction("WAIT", { version: 1, hasDeployableCapital: false, thesisHealthScore: 70 });
    const current = withAction("CONSIDER_BUYING", { version: 2, hasDeployableCapital: null, thesisHealthScore: 70 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.reasonCodes).toContain("DEPLOYABLE_CAPITAL_UNKNOWN");
  });

  it("an unchanged capital status never adds a capital reason code to an otherwise-material transition", () => {
    const previous = withAction("HOLD", { version: 1, hasDeployableCapital: true, thesisHealthScore: 79 });
    const current = withAction("CONSIDER_REDUCING", {
      version: 2,
      hasDeployableCapital: true,
      thesisHealthScore: 63,
      positionPlPercent: 7,
    });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.reasonCodes.some((code) => code.startsWith("DEPLOYABLE_CAPITAL_"))).toBe(false);
  });
});

describe("compareDecisionSnapshots — material action transitions (Phase 4/5)", () => {
  it("HOLD -> CONSIDER_REDUCING is material, HIGH severity", () => {
    const previous = withAction("HOLD", { version: 1 });
    const current = withAction("CONSIDER_REDUCING", { version: 2, thesisHealthScore: 63, positionPlPercent: 7 });
    const decision = buildDecision({});
    const transition = compareDecisionSnapshots({ previous, current, decision });
    expect(transition.material).toBe(true);
    expect(transition.severity).toBe("HIGH");
    expect(transition.reasonCodes).toContain("PROFIT_PROTECTION");
  });

  it("CONSIDER_REDUCING -> CONSIDER_SELLING via critical override is CRITICAL severity", () => {
    const previous = withAction("CONSIDER_REDUCING", { version: 1 });
    const current = withAction("CONSIDER_SELLING", { version: 2, thesisHealthState: "INVALIDATING" });
    const decision = buildDecision({});
    decision.criticalOverrideApplied = true;
    const transition = compareDecisionSnapshots({ previous, current, decision });
    expect(transition.material).toBe(true);
    expect(transition.severity).toBe("CRITICAL");
    expect(transition.criticalOverride).toBe(true);
  });

  it("CONSIDER_REDUCING -> HOLD is a recovery transition with THESIS_RECOVERY reason code", () => {
    const previous = withAction("CONSIDER_REDUCING", { version: 1, thesisHealthScore: 61, thesisHealthState: "FRAGILE" });
    const current = withAction("HOLD", { version: 2, thesisHealthScore: 76, thesisHealthState: "HEALTHY" });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.material).toBe(true);
    expect(transition.recovery).toBe(true);
    expect(transition.severity).toBe("HIGH");
    expect(transition.reasonCodes).toContain("THESIS_RECOVERY");
    expect(transition.reasonCodes).toContain("THESIS_HEALTH_IMPROVED");
  });

  it("WAIT -> CONSIDER_BUYING is a material HIGH-severity opportunity transition", () => {
    const previous = withAction("WAIT", { version: 1 });
    const current = withAction("CONSIDER_BUYING", { version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({ isHeld: false }) });
    expect(transition.material).toBe(true);
    expect(transition.severity).toBe("HIGH");
  });

  it("CONSIDER_BUYING -> WAIT (opportunity decay) is material HIGH severity", () => {
    const previous = withAction("CONSIDER_BUYING", { version: 1 });
    const current = withAction("WAIT", { version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({ isHeld: false }) });
    expect(transition.material).toBe(true);
    expect(transition.severity).toBe("HIGH");
  });

  it("STAY_AWAY -> WAIT is material MEDIUM severity", () => {
    const previous = withAction("STAY_AWAY", { version: 1 });
    const current = withAction("WAIT", { version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({ isHeld: false }) });
    expect(transition.material).toBe(true);
    expect(transition.severity).toBe("MEDIUM");
  });
});

describe("compareDecisionSnapshots — ownership/cost-basis/profile context (Phase 13/14/25/26/42)", () => {
  it("flags POSITION_OPENED without implying a market-driven downgrade", () => {
    const previous = withAction("CONSIDER_BUYING", { version: 1, owned: false });
    const current = withAction("HOLD", { version: 2, owned: true });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({ isHeld: true }) });
    expect(transition.ownershipChanged).toBe(true);
    expect(transition.reasonCodes).toContain("POSITION_OPENED");
  });

  it("flags POSITION_CLOSED, never described as a market sell signal", () => {
    const previous = withAction("HOLD", { version: 1, owned: true });
    const current = withAction("WAIT", { version: 2, owned: false });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({ isHeld: false }) });
    expect(transition.ownershipChanged).toBe(true);
    expect(transition.reasonCodes).toContain("POSITION_CLOSED");
  });

  it("flags COST_BASIS_BECAME_KNOWN", () => {
    const previous = withAction("HOLD", { version: 1, costBasisKnown: false });
    const current = withAction("CONSIDER_REDUCING", { version: 2, costBasisKnown: true, positionPlPercent: -12 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.reasonCodes).toContain("COST_BASIS_BECAME_KNOWN");
  });

  it("flags PROFILE_POLICY_CHANGED when the fingerprint differs and a previous one existed", () => {
    const previous = withAction("HOLD", { version: 1, profileFingerprint: "BALANCED|SWING|BALANCED_ACTIVITY|TOL_10|BALANCED|MODERATE|READY" });
    const current = withAction("CONSIDER_REDUCING", { version: 2, profileFingerprint: "BALANCED|SWING|BALANCED_ACTIVITY|TOL_5|PROTECT_EARLY|MODERATE|READY" });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(transition.profilePolicyChanged).toBe(true);
    expect(transition.reasonCodes).toContain("PROFILE_POLICY_CHANGED");
  });
});

describe("compareDecisionSnapshots — idempotent event identity (Phase 39)", () => {
  it("produces the same deterministic eventId for the same (userId, symbol, version)", () => {
    const previous = withAction("HOLD", { version: 1 });
    const current = withAction("CONSIDER_REDUCING", { version: 2 });
    const t1 = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    const t2 = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(t1.eventId).toBe(t2.eventId);
    expect(t1.eventId).toBe(`${FIXTURE_USER_ID}:NVDA:t:2`);
  });
});
