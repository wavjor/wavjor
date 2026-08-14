import { describe, expect, it } from "vitest";
import { buildThesisWarningAlert } from "@/features/smart-alerts/builder";
import { buildThesisWarningSummary } from "@/features/smart-alerts/copy";
import { isThesisWarningWorthy } from "@/features/smart-alerts/policy";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import { runSmartAlerts } from "@/features/smart-alerts/service";
import { createInMemorySmartAlertRepository } from "@/features/smart-alerts/in-memory-repository";
import type { DecisionTransition } from "@/features/decision-tracking/types";

/**
 * Smart Alerts V3 (11.1) — "important but not actionable": owned, Human
 * Action UNCHANGED, but real thesis deterioration. `isThesisWarningWorthy`
 * (policy.ts) and the `THESIS_DETERIORATION_NO_ACTION_CHANGE` reason code
 * (types.ts) both existed before this phase but were never wired to a
 * builder or the service pipeline — this closes that real, pre-existing
 * gap.
 */

const USER = "user-1";
const NOW = "2026-08-15T00:00:00.000Z";

describe("buildThesisWarningAlert", () => {
  it("is always LOW severity / ACTIVITY_ONLY — never actionable, never interrupts the user", () => {
    const snapshot = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", owned: true });
    const alert = buildThesisWarningAlert({ userId: USER, symbol: "AAPL", current: snapshot, owned: true, now: NOW });
    expect(alert.severity).toBe("LOW");
    expect(alert.deliveryLevel).toBe("ACTIVITY_ONLY");
    expect(alert.requiresAttention).toBe(false);
    expect(alert.notificationEligible).toBe(false);
  });

  it("previousAction equals action — the action never changed, by construction", () => {
    const snapshot = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", owned: true });
    const alert = buildThesisWarningAlert({ userId: USER, symbol: "AAPL", current: snapshot, owned: true, now: NOW });
    expect(alert.action).toBe("HOLD");
    expect(alert.previousAction).toBe("HOLD");
    expect(alert.decisionTransitionId).toBeNull();
  });

  it("carries the THESIS_DETERIORATION_NO_ACTION_CHANGE reason code", () => {
    const snapshot = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", owned: true });
    const alert = buildThesisWarningAlert({ userId: USER, symbol: "AAPL", current: snapshot, owned: true, now: NOW });
    expect(alert.reasonCodes).toContain("THESIS_DETERIORATION_NO_ACTION_CHANGE");
  });

  it("summary explains no action change while naming the real deterioration", () => {
    const snapshot = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      owned: true,
      thesisHealthTrend: "RAPIDLY_DETERIORATING",
    });
    const summary = buildThesisWarningSummary(snapshot);
    expect(summary).toContain("No action change");
    expect(summary).toContain("hold");
    expect(summary).toContain("deteriorating quickly");
  });
});

describe("isThesisWarningWorthy (pre-existing, previously unwired)", () => {
  it("owned + unchanged action + real double-digit score drop + deteriorating trend -> worthy", () => {
    const previous = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      thesisHealthScore: 70,
      thesisHealthTrend: "STABLE",
    });
    const current = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      thesisHealthScore: 55,
      thesisHealthTrend: "DETERIORATING",
    });
    expect(isThesisWarningWorthy({ owned: true, previous, current })).toBe(true);
  });

  it("unowned -> never worthy, regardless of deterioration", () => {
    const previous = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "WAIT", thesisHealthScore: 70 });
    const current = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "WAIT",
      thesisHealthScore: 40,
      thesisHealthTrend: "RAPIDLY_DETERIORATING",
    });
    expect(isThesisWarningWorthy({ owned: false, previous, current })).toBe(false);
  });

  it("action changed -> never worthy (a real transition covers this case instead)", () => {
    const previous = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", thesisHealthScore: 70 });
    const current = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "CONSIDER_SELLING",
      thesisHealthScore: 40,
      thesisHealthTrend: "RAPIDLY_DETERIORATING",
    });
    expect(isThesisWarningWorthy({ owned: true, previous, current })).toBe(false);
  });
});

describe("runSmartAlerts — thesis-warning integration (11.1)", () => {
  it("a symbol with no material transition but real thesis deterioration produces a thesis-warning alert", async () => {
    const previous = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      owned: true,
      thesisHealthScore: 70,
      thesisHealthTrend: "STABLE",
    });
    const current = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      owned: true,
      thesisHealthScore: 50,
      thesisHealthTrend: "DETERIORATING",
    });
    const repository = createInMemorySmartAlertRepository();
    const result = await runSmartAlerts({
      userId: USER,
      now: NOW,
      transitions: [], // no material transition this run
      snapshotsBySymbol: new Map([["AAPL", current]]),
      previousSnapshotsBySymbol: new Map([["AAPL", previous]]),
      decisionReady: true,
      repository,
    });
    expect(result.byCategory.THESIS_WARNING).toBe(1);
    expect(result.notificationEligibleCount).toBe(0); // LOW severity never notifies
  });

  it("omitting previousSnapshotsBySymbol entirely produces zero thesis-warning alerts — exact pre-existing behavior for every caller that doesn't pass it", async () => {
    const current = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", owned: true });
    const repository = createInMemorySmartAlertRepository();
    const result = await runSmartAlerts({
      userId: USER,
      now: NOW,
      transitions: [],
      snapshotsBySymbol: new Map([["AAPL", current]]),
      decisionReady: true,
      repository,
    });
    expect(result.byCategory.THESIS_WARNING).toBe(0);
  });

  it("a symbol WITH a material transition this run never also gets a thesis-warning alert (mutually exclusive)", async () => {
    const previous = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "HOLD",
      owned: true,
      thesisHealthScore: 70,
    });
    const current = buildDecisionSnapshotFixture({
      symbol: "AAPL",
      action: "CONSIDER_SELLING",
      owned: true,
      thesisHealthScore: 40,
    });
    const transition: DecisionTransition = {
      userId: USER,
      symbol: "AAPL",
      eventId: `${USER}:AAPL:t:2`,
      from: "HOLD",
      to: "CONSIDER_SELLING",
      changed: true,
      material: true,
      severity: "HIGH",
      reasonCodes: ["THESIS_HEALTH_DETERIORATED"],
      explanation: "The thesis weakened.",
      occurredAt: NOW,
      previousObservedAt: "2026-08-14T20:00:00.000Z",
      thesisHealthDelta: -30,
      pnlContext: null,
      criticalOverride: false,
      recovery: false,
      ownershipChanged: false,
      positionContextChanged: false,
      profilePolicyChanged: false,
    };
    const repository = createInMemorySmartAlertRepository();
    const result = await runSmartAlerts({
      userId: USER,
      now: NOW,
      transitions: [transition],
      snapshotsBySymbol: new Map([["AAPL", current]]),
      previousSnapshotsBySymbol: new Map([["AAPL", previous]]),
      decisionReady: true,
      repository,
    });
    expect(result.byCategory.DECISION_CHANGED + result.byCategory.POSITION_RISK).toBe(1);
    expect(result.byCategory.THESIS_WARNING).toBe(0);
  });
});
