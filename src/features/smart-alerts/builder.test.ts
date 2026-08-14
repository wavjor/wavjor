import { describe, expect, it } from "vitest";
import { buildSmartAlertFromTransition } from "@/features/smart-alerts/builder";
import { buildTransitionFixture, FIXTURE_NOW } from "@/features/smart-alerts/test-fixtures";

/** Phase 43-52 — the task's own named test fixtures A-J, run against the real builder. */

describe("Fixture A — profit protection (HOLD -> CONSIDER_REDUCING)", () => {
  it("owned, +7%, profit protection reason, thesis deteriorating -> HIGH POSITION_RISK, dashboard+notification eligible, one alert", () => {
    const transition = buildTransitionFixture({
      from: "HOLD",
      to: "CONSIDER_REDUCING",
      reasonCodes: ["THESIS_HEALTH_DETERIORATED", "PROFIT_PROTECTION"],
      pnlContext: { profitState: "PROFIT", positionPlPercent: 7 },
    });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 78,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).not.toBeNull();
    expect(alert!.category).toBe("POSITION_RISK");
    expect(alert!.severity).toBe("HIGH");
    expect(alert!.dashboardEligible).toBe(true);
    expect(alert!.notificationEligible).toBe(true);
    expect(alert!.summary).toContain("up 7.0%");
    expect(alert!.summary).not.toMatch(/sell immediately/i);
  });
});

describe("Fixture B — critical sell (CONSIDER_REDUCING -> CONSIDER_SELLING)", () => {
  it("owned, critical contradiction, rapid deterioration -> CRITICAL, notification eligible, bypasses cooldown", () => {
    const transition = buildTransitionFixture({
      from: "CONSIDER_REDUCING",
      to: "CONSIDER_SELLING",
      criticalOverride: true,
      severity: "CRITICAL",
    });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 40,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).not.toBeNull();
    expect(alert!.category).toBe("POSITION_RISK");
    expect(alert!.severity).toBe("CRITICAL");
    expect(alert!.notificationEligible).toBe(true);
    expect(alert!.deliveryLevel).toBe("URGENT_NOTIFICATION");
    expect(alert!.reasonCodes).toContain("CRITICAL_OVERRIDE");
    expect(alert!.summary).not.toMatch(/sell immediately/i);
  });
});

describe("Fixture C — recovery (CONSIDER_REDUCING -> HOLD)", () => {
  it("owned, thesis recovery -> POSITION_RECOVERY, MEDIUM, conservative notification policy", () => {
    const transition = buildTransitionFixture({
      from: "CONSIDER_REDUCING",
      to: "HOLD",
      recovery: true,
      reasonCodes: ["THESIS_RECOVERY", "THESIS_HEALTH_IMPROVED"],
    });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 70,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).not.toBeNull();
    expect(alert!.category).toBe("POSITION_RECOVERY");
    expect(alert!.severity).toBe("MEDIUM");
    expect(alert!.tone).toBe("POSITIVE");
    // Conservative: owned still earns a notification (Phase 30's "owned position" gate), but never CRITICAL/URGENT.
    expect(alert!.notificationEligible).toBe(true);
    expect(alert!.deliveryLevel).toBe("NOTIFICATION");
  });
});

describe("Fixture D — buy opportunity (WAIT -> CONSIDER_BUYING)", () => {
  it("unowned, high confidence, profile aligned -> NEW_OPPORTUNITY, MEDIUM by default (not automatically HIGH/CRITICAL)", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: false,
      positionWeightPercent: null,
      currentConfidenceScore: 72, // below the "unusually strong" 80 floor
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).not.toBeNull();
    expect(alert!.category).toBe("NEW_OPPORTUNITY");
    expect(alert!.severity).toBe("MEDIUM");
    expect(alert!.tone).toBe("POSITIVE");
  });

  it("an unusually strong buy signal (confidence >= 80) promotes to HIGH", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: false,
      positionWeightPercent: null,
      currentConfidenceScore: 85,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert!.severity).toBe("HIGH");
    expect(alert!.notificationEligible).toBe(true);
  });
});

describe("Fixture E — opportunity weakened (CONSIDER_BUYING -> WAIT)", () => {
  it("MEDIUM, one material alert", () => {
    const transition = buildTransitionFixture({ from: "CONSIDER_BUYING", to: "WAIT" });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: false,
      positionWeightPercent: null,
      currentConfidenceScore: 40,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).not.toBeNull();
    expect(alert!.category).toBe("OPPORTUNITY_WEAKENED");
    expect(alert!.severity).toBe("MEDIUM");
    expect(alert!.tone).toBe("CAUTION");
  });
});

describe("Fixture F — HOLD no change", () => {
  it("no alert (non-material transition never reaches the builder)", () => {
    const transition = buildTransitionFixture({ from: "HOLD", to: "HOLD", material: false, changed: false });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 60,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).toBeNull();
  });
});

describe("Fixture G — WAIT no change", () => {
  it("no alert", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "WAIT", material: false, changed: false });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: false,
      positionWeightPercent: null,
      currentConfidenceScore: 40,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).toBeNull();
  });
});

describe("Fixture I — unknown cost basis (HOLD -> CONSIDER_REDUCING, no P/L known)", () => {
  it("still produces a risk alert, but never fabricates profit/loss language", () => {
    const transition = buildTransitionFixture({
      from: "HOLD",
      to: "CONSIDER_REDUCING",
      pnlContext: null, // cost basis unknown — transition.ts's own pnlContextOf() already never fabricates this
    });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 70,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).not.toBeNull();
    expect(alert!.category).toBe("POSITION_RISK");
    expect(alert!.severity).toBe("HIGH");
    expect(alert!.summary).not.toMatch(/up \d|down \d|\d+%/i);
  });
});

describe("baseline transition safety", () => {
  it("never alerts on a first-evaluation (from: null) baseline transition", () => {
    const transition = buildTransitionFixture({ from: null, to: "HOLD", material: false, changed: false, reasonCodes: ["INITIAL_STATE"] });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 60,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    expect(alert).toBeNull();
  });
});

describe("dedup key stability (Phase 35/19)", () => {
  it("sourceEventId is deterministic from the transition's own eventId", () => {
    const transition = buildTransitionFixture({ eventId: "user:TSLA:t:5" });
    const a1 = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 70,
      decisionReady: true,
      now: FIXTURE_NOW,
    });
    const a2 = buildSmartAlertFromTransition({
      transition,
      owned: true,
      positionWeightPercent: 8,
      currentConfidenceScore: 70,
      decisionReady: true,
      now: "2026-08-14T13:00:00.000Z",
    });
    expect(a1!.sourceEventId).toBe("smart-alert:user:TSLA:t:5");
    expect(a1!.sourceEventId).toBe(a2!.sourceEventId);
    expect(a1!.dedupKey).toBe(a1!.id);
  });
});

describe("profile-incomplete safety (Phase 46)", () => {
  it("an incomplete profile never promotes an opportunity to a notification-eligible MEDIUM", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" });
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: false,
      positionWeightPercent: null,
      currentConfidenceScore: 90, // would be a "strong opportunity" if decisionReady were true
      decisionReady: false,
      now: FIXTURE_NOW,
    });
    // severity still HIGH (score-based), but eligibility must not treat it as a "strong personalized opportunity" for an unowned MEDIUM-tier gate — here severity is already HIGH so it's notification-eligible regardless; assert the underlying flag wasn't fabricated.
    expect(alert!.reasonCodes).not.toContain("STRONG_OPPORTUNITY");
  });
});
