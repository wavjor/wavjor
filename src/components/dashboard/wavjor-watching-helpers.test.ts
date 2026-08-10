import { describe, expect, it } from "vitest";
import { dedupeByAlertName } from "@/components/dashboard/wavjor-watching-helpers";
import type { AlertRule } from "@/lib/mock-alerts-data";

function buildRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: "rule-1",
    category: "portfolio-risk",
    targetLabel: "BTC",
    metricLabel: "One holding represents a significant portion of your portfolio.",
    notificationMethod: "push",
    enabled: true,
    lastTriggered: null,
    triggeredToday: true,
    isAiGenerated: true,
    createdAt: "2026-08-02T21:04:41.674Z",
    symbol: "BTC",
    alertType: null,
    targetValue: null,
    alertName: "personal-intelligence:single-holding:BTC",
    conditionMet: false,
    ...overrides,
  };
}

describe("dedupeByAlertName", () => {
  it("collapses real production duplicates (same alertName, different id) into one row, keeping the most recently created", () => {
    const older = buildRule({ id: "rule-older", createdAt: "2026-08-02T21:04:41.674Z" });
    const newer = buildRule({ id: "rule-newer", createdAt: "2026-08-02T21:05:25.681Z" });
    const result = dedupeByAlertName([older, newer]);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("rule-newer");
  });

  it("never collapses two rows that both have alertName: null (e.g. distinct user-created price alerts) — each is its own identity", () => {
    const priceAlertA = buildRule({
      id: "price-a",
      alertName: null,
      isAiGenerated: false,
      category: "price",
      symbol: "NVDA",
    });
    const priceAlertB = buildRule({
      id: "price-b",
      alertName: null,
      isAiGenerated: false,
      category: "price",
      symbol: "AMZN",
    });
    const result = dedupeByAlertName([priceAlertA, priceAlertB]);

    expect(result).toHaveLength(2);
  });

  it("distinct alertNames are never collapsed with each other", () => {
    const rules = [
      buildRule({ id: "a", alertName: "personal-intelligence:single-holding:BTC" }),
      buildRule({ id: "b", alertName: "personal-intelligence:diversification" }),
      buildRule({ id: "c", alertName: "personal-intelligence:concentration:Crypto" }),
    ];
    const result = dedupeByAlertName(rules);

    expect(result).toHaveLength(3);
  });

  it("the real production shape: 3 duplicate BTC rows collapse to exactly 1", () => {
    const rules = [
      buildRule({ id: "3be335ff", createdAt: "2026-08-02T21:04:41.674Z" }),
      buildRule({ id: "0600a131", createdAt: "2026-08-02T21:05:04.303Z" }),
      buildRule({ id: "3fd64497", createdAt: "2026-08-02T21:05:25.681Z" }),
    ];
    const result = dedupeByAlertName(rules);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("3fd64497");
  });

  it("an empty list is safe", () => {
    expect(dedupeByAlertName([])).toEqual([]);
  });

  it("a single rule with no duplicates passes through unchanged", () => {
    const rule = buildRule();
    expect(dedupeByAlertName([rule])).toEqual([rule]);
  });
});
