import { describe, expect, it } from "vitest";
import { buildPeriodicSummary } from "@/features/smart-alerts/periodic-summary";
import { buildTransitionFixture, FIXTURE_NOW } from "@/features/smart-alerts/test-fixtures";
import { buildSmartAlertFromTransition } from "@/features/smart-alerts/builder";
import type { SmartAlert } from "@/features/smart-alerts/types";

function alertWith(overrides: Partial<SmartAlert>): SmartAlert {
  const built = buildSmartAlertFromTransition({
    transition: buildTransitionFixture(),
    owned: true,
    positionWeightPercent: 10,
    currentConfidenceScore: 50,
    decisionReady: true,
    now: FIXTURE_NOW,
  });
  if (!built) throw new Error("test: fixture didn't produce an alert");
  return { ...built, ...overrides };
}

describe("buildPeriodicSummary", () => {
  it("an empty alert list produces isEmpty: true and zero counts", () => {
    const summary = buildPeriodicSummary({ userId: "u1", windowStart: "a", windowEnd: "b", alerts: [] });
    expect(summary.isEmpty).toBe(true);
    expect(summary.totalCount).toBe(0);
    expect(summary.byCategory).toEqual([]);
  });

  it("excludes CRITICAL/HIGH severity — those already interrupted the user directly", () => {
    const alerts = [
      alertWith({ id: "1", severity: "CRITICAL", category: "POSITION_RISK", symbol: "AAPL" }),
      alertWith({ id: "2", severity: "HIGH", category: "POSITION_RISK", symbol: "TSLA" }),
      alertWith({ id: "3", severity: "MEDIUM", category: "NEW_OPPORTUNITY", symbol: "NVDA" }),
    ];
    const summary = buildPeriodicSummary({ userId: "u1", windowStart: "a", windowEnd: "b", alerts });
    expect(summary.totalCount).toBe(1);
    expect(summary.symbolsInvolved).toEqual(["NVDA"]);
  });

  it("groups by category with deduplicated, sorted symbols and a count per category", () => {
    const alerts = [
      alertWith({ id: "1", severity: "MEDIUM", category: "THESIS_WARNING", symbol: "TSLA" }),
      alertWith({ id: "2", severity: "LOW", category: "THESIS_WARNING", symbol: "AAPL" }),
      alertWith({ id: "3", severity: "LOW", category: "THESIS_WARNING", symbol: "AAPL" }), // same symbol twice
      alertWith({ id: "4", severity: "MEDIUM", category: "NEW_OPPORTUNITY", symbol: "NVDA" }),
    ];
    const summary = buildPeriodicSummary({ userId: "u1", windowStart: "a", windowEnd: "b", alerts });
    const thesisGroup = summary.byCategory.find((g) => g.category === "THESIS_WARNING");
    expect(thesisGroup?.count).toBe(3);
    expect(thesisGroup?.symbols).toEqual(["AAPL", "TSLA"]); // deduplicated + sorted
    expect(summary.symbolsInvolved).toEqual(["AAPL", "NVDA", "TSLA"]);
  });

  it("byCategory is sorted by count descending, most-active category first", () => {
    const alerts = [
      alertWith({ id: "1", severity: "LOW", category: "NEW_OPPORTUNITY", symbol: "A" }),
      alertWith({ id: "2", severity: "LOW", category: "THESIS_WARNING", symbol: "B" }),
      alertWith({ id: "3", severity: "LOW", category: "THESIS_WARNING", symbol: "C" }),
    ];
    const summary = buildPeriodicSummary({ userId: "u1", windowStart: "a", windowEnd: "b", alerts });
    expect(summary.byCategory[0].category).toBe("THESIS_WARNING");
  });

  it("a symbol-less alert (null symbol) never appears in symbolsInvolved but still counts toward totalCount", () => {
    const alerts = [alertWith({ id: "1", severity: "LOW", category: "SYSTEM_STATUS", symbol: null })];
    const summary = buildPeriodicSummary({ userId: "u1", windowStart: "a", windowEnd: "b", alerts });
    expect(summary.totalCount).toBe(1);
    expect(summary.symbolsInvolved).toEqual([]);
  });
});
