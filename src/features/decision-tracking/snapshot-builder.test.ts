import { describe, expect, it } from "vitest";
import {
  buildDecisionSnapshot,
  buildProfileFingerprint,
  toHumanActionSnapshot,
  toThesisHealthComparisonInput,
} from "@/features/decision-tracking/snapshot-builder";
import { buildDecision, FIXTURE_NOW, FIXTURE_USER_ID } from "@/features/decision-tracking/test-fixtures";
import { buildDecisionProfile, buildPersonalContext, buildPositionContext } from "@/features/human-action-engine/test-fixtures";

describe("buildDecisionSnapshot", () => {
  it("starts version at 1 with no previous, and bumps by exactly 1 with a previous", () => {
    const decision = buildDecision();
    const first = buildDecisionSnapshot({
      userId: FIXTURE_USER_ID,
      decision,
      previous: null,
      profile: null,
      observedAt: FIXTURE_NOW,
    });
    expect(first.version).toBe(1);

    const second = buildDecisionSnapshot({
      userId: FIXTURE_USER_ID,
      decision,
      previous: first,
      profile: null,
      observedAt: "2026-08-14T12:10:00.000Z",
    });
    expect(second.version).toBe(2);
  });

  it("costBasisKnown mirrors PositionContext.unrealizedPLPercent !== null, never independently re-derived", () => {
    const decisionUnknownCost = buildDecision({
      isHeld: true,
      position: buildPositionContext({ costBasisEstimated: true, unrealizedPLPercent: null, unrealizedPLAbsolute: null }),
    });
    const snapshot = buildDecisionSnapshot({
      userId: FIXTURE_USER_ID,
      decision: decisionUnknownCost,
      previous: null,
      profile: null,
      observedAt: FIXTURE_NOW,
    });
    expect(snapshot.costBasisKnown).toBe(false);
    expect(snapshot.owned).toBe(true);
  });

  it("actionChangedAt only advances when the action actually differs from the previous snapshot", () => {
    const decision = buildDecision();
    const first = buildDecisionSnapshot({ userId: FIXTURE_USER_ID, decision, previous: null, profile: null, observedAt: FIXTURE_NOW });
    const sameActionLater = buildDecisionSnapshot({
      userId: FIXTURE_USER_ID,
      decision,
      previous: first,
      profile: null,
      observedAt: "2026-08-14T13:00:00.000Z",
    });
    expect(sameActionLater.actionChangedAt).toBe(first.actionChangedAt);

    const changedDecision = buildDecision({});
    changedDecision.action = changedDecision.action === "HOLD" ? "WAIT" : "HOLD";
    const differentAction = buildDecisionSnapshot({
      userId: FIXTURE_USER_ID,
      decision: changedDecision,
      previous: first,
      profile: null,
      observedAt: "2026-08-14T14:00:00.000Z",
    });
    expect(differentAction.actionChangedAt).toBe("2026-08-14T14:00:00.000Z");
  });
});

describe("buildProfileFingerprint", () => {
  it("is null for a null profile", () => {
    expect(buildProfileFingerprint(null)).toBeNull();
  });

  it("changes when a policy-relevant field changes", () => {
    const a = buildProfileFingerprint(buildDecisionProfile({ profitProtectionStyle: "BALANCED" }));
    const b = buildProfileFingerprint(buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }));
    expect(a).not.toBe(b);
  });

  it("is stable for identical profile inputs (deterministic)", () => {
    const a = buildProfileFingerprint(buildDecisionProfile());
    const b = buildProfileFingerprint(buildDecisionProfile());
    expect(a).toBe(b);
  });
});

describe("toHumanActionSnapshot / toThesisHealthComparisonInput", () => {
  it("round-trips the fields human-action-engine/stability.ts needs", () => {
    const decision = buildDecision();
    const snapshot = buildDecisionSnapshot({ userId: FIXTURE_USER_ID, decision, previous: null, profile: null, observedAt: FIXTURE_NOW });
    const humanActionSnapshot = toHumanActionSnapshot(snapshot);
    expect(humanActionSnapshot.action).toBe(snapshot.action);
    expect(humanActionSnapshot.assetSymbol).toBe(snapshot.symbol);
    expect(humanActionSnapshot.version).toBe(snapshot.version);
  });

  it("returns null for a null snapshot, and a real comparison input with empty familyStates otherwise", () => {
    expect(toThesisHealthComparisonInput(null)).toBeNull();

    const decision = buildDecision();
    const snapshot = buildDecisionSnapshot({ userId: FIXTURE_USER_ID, decision, previous: null, profile: null, observedAt: FIXTURE_NOW });
    const comparison = toThesisHealthComparisonInput(snapshot);
    expect(comparison).not.toBeNull();
    expect(comparison!.snapshot.score).toBe(snapshot.thesisHealthScore);
    expect(comparison!.snapshot.contradictionSeverity).toBe(snapshot.contradictionSeverity);
    expect(comparison!.familyStates).toEqual([]);
  });
});

describe("buildDecisionSnapshot — Cash / Deployable Capital V1", () => {
  it("hasDeployableCapital mirrors the decision's personalContext verbatim, including the null (unknown) case", () => {
    const knownFalse = buildDecision({ personalContext: buildPersonalContext({ hasDeployableCapital: false }) });
    const snapshotFalse = buildDecisionSnapshot({ userId: FIXTURE_USER_ID, decision: knownFalse, previous: null, profile: null, observedAt: FIXTURE_NOW });
    expect(snapshotFalse.hasDeployableCapital).toBe(false);

    const unknown = buildDecision({
      personalContext: buildPersonalContext({ hasDeployableCapital: null, deployableCapitalContext: null }),
    });
    const snapshotUnknown = buildDecisionSnapshot({ userId: FIXTURE_USER_ID, decision: unknown, previous: null, profile: null, observedAt: FIXTURE_NOW });
    expect(snapshotUnknown.hasDeployableCapital).toBeNull();
  });
});
