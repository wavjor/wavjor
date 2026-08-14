import { describe, expect, it } from "vitest";
import {
  applyAlertDeliveryPolicy,
  applyFloodControl,
  applySymbolCooldown,
  MAX_NOTIFICATIONS_PER_EVALUATION,
} from "@/features/smart-alerts/delivery-policy";
import type { SmartAlert, SmartAlertSeverity } from "@/features/smart-alerts/types";

function alert(overrides: Partial<SmartAlert> = {}): SmartAlert {
  return {
    id: "smart-alert:u:SYM:t:1",
    userId: "u",
    symbol: "SYM",
    severity: "MEDIUM",
    category: "DECISION_CHANGED",
    tone: "NEUTRAL",
    title: "SYM decision changed",
    summary: "summary",
    action: "HOLD",
    previousAction: "CONSIDER_REDUCING",
    decisionTransitionId: "u:SYM:t:1",
    sourceEventId: "smart-alert:u:SYM:t:1",
    owned: true,
    personalImpact: "MEDIUM",
    requiresAttention: true,
    dashboardEligible: true,
    notificationEligible: true,
    deliveryLevel: "NOTIFICATION",
    reasonCodes: [],
    createdAt: "2026-08-14T12:00:00.000Z",
    expiresAt: null,
    dedupKey: "smart-alert:u:SYM:t:1",
    version: 1,
    ...overrides,
  };
}

describe("applySymbolCooldown (Phase 31)", () => {
  it("downgrades a non-critical alert when a recent prior alert exists for the same symbol", () => {
    const a = alert({ severity: "MEDIUM" });
    const result = applySymbolCooldown({
      alerts: [a],
      recentAlertAtBySymbol: new Map([["SYM", "2026-08-14T11:50:00.000Z"]]), // 10 min ago
      now: "2026-08-14T12:00:00.000Z",
    });
    expect(result[0].notificationEligible).toBe(false);
    expect(result[0].deliveryLevel).toBe("ACTIVITY_ONLY");
  });

  it("CRITICAL always bypasses cooldown — the task's own named example", () => {
    const a = alert({ severity: "CRITICAL" });
    const result = applySymbolCooldown({
      alerts: [a],
      recentAlertAtBySymbol: new Map([["SYM", "2026-08-14T11:40:00.000Z"]]), // 20 min ago, well within cooldown window
      now: "2026-08-14T12:00:00.000Z",
    });
    expect(result[0].notificationEligible).toBe(true);
    expect(result[0].severity).toBe("CRITICAL");
  });

  it("no recent alert for the symbol — unaffected", () => {
    const a = alert({ symbol: "OTHER" });
    const result = applySymbolCooldown({
      alerts: [a],
      recentAlertAtBySymbol: new Map([["SYM", "2026-08-14T11:50:00.000Z"]]),
      now: "2026-08-14T12:00:00.000Z",
    });
    expect(result[0].notificationEligible).toBe(true);
  });

  it("outside the cooldown window — unaffected", () => {
    const a = alert({ severity: "MEDIUM" });
    const result = applySymbolCooldown({
      alerts: [a],
      recentAlertAtBySymbol: new Map([["SYM", "2026-08-14T10:00:00.000Z"]]), // 2h ago
      now: "2026-08-14T12:00:00.000Z",
    });
    expect(result[0].notificationEligible).toBe(true);
  });
});

describe("applyFloodControl (Phase 32/33)", () => {
  it("bounds MEDIUM notification-eligible alerts to MAX_NOTIFICATIONS_PER_EVALUATION, downgrading the rest to activity-only — never dropping them", () => {
    const alerts = Array.from({ length: 10 }, (_, i) =>
      alert({ id: `a${i}`, sourceEventId: `a${i}`, symbol: `SYM${i}`, severity: "MEDIUM" }),
    );
    const result = applyFloodControl(alerts);
    expect(result).toHaveLength(10); // history preserved (Phase 22)
    const stillNotifying = result.filter((a) => a.notificationEligible);
    expect(stillNotifying).toHaveLength(MAX_NOTIFICATIONS_PER_EVALUATION);
  });

  it("never hides a critical owned-position alert, even alongside many others", () => {
    const critical = alert({ id: "critical", sourceEventId: "critical", severity: "CRITICAL", symbol: "TSLA" });
    const many = Array.from({ length: 10 }, (_, i) =>
      alert({ id: `a${i}`, sourceEventId: `a${i}`, symbol: `SYM${i}`, severity: "MEDIUM" }),
    );
    const result = applyFloodControl([critical, ...many]);
    const found = result.find((a) => a.id === "critical");
    expect(found?.notificationEligible).toBe(true);
    expect(found?.severity).toBe("CRITICAL");
  });

  it("HIGH alerts are never subject to the bound either", () => {
    const highs = Array.from({ length: 5 }, (_, i) =>
      alert({ id: `h${i}`, sourceEventId: `h${i}`, severity: "HIGH" as SmartAlertSeverity, symbol: `H${i}` }),
    );
    const result = applyFloodControl(highs);
    expect(result.every((a) => a.notificationEligible)).toBe(true);
  });
});

describe("applyAlertDeliveryPolicy — full pipeline", () => {
  it("critical never suppressed even with cooldown + flood control together (Phase 8 acceptance case 8)", () => {
    const critical = alert({ id: "c", sourceEventId: "c", severity: "CRITICAL", symbol: "TSLA" });
    const mediums = Array.from({ length: 10 }, (_, i) =>
      alert({ id: `m${i}`, sourceEventId: `m${i}`, severity: "MEDIUM", symbol: `SYM${i}` }),
    );
    const result = applyAlertDeliveryPolicy({
      alerts: [critical, ...mediums],
      recentAlertAtBySymbol: new Map(),
      now: "2026-08-14T12:00:00.000Z",
    });
    const notifying = result.filter((a) => a.notificationEligible);
    // critical + at most MAX_NOTIFICATIONS_PER_EVALUATION mediums — user is not flooded with 11 notifications.
    expect(notifying.length).toBeLessThanOrEqual(1 + MAX_NOTIFICATIONS_PER_EVALUATION);
    expect(notifying.some((a) => a.severity === "CRITICAL")).toBe(true);
    expect(result[0].severity).toBe("CRITICAL"); // final sort — critical leads
  });
});
