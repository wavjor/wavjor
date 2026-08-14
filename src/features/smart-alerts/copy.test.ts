import { describe, expect, it } from "vitest";
import { buildSmartAlertActionLine, buildSmartAlertSummary, buildSmartAlertTitle } from "@/features/smart-alerts/copy";
import { buildTransitionFixture } from "@/features/smart-alerts/test-fixtures";

describe("buildSmartAlertTitle", () => {
  it("is deterministic per category, never a raw enum", () => {
    expect(buildSmartAlertTitle("TSLA", "POSITION_RISK")).toBe("TSLA may need attention");
    expect(buildSmartAlertTitle("NVDA", "NEW_OPPORTUNITY")).toBe("NVDA is a new opportunity");
    expect(buildSmartAlertTitle(null, "DECISION_CHANGED")).toBe("This situation decision changed");
  });
});

describe("buildSmartAlertSummary — P/L honesty (Phase 26)", () => {
  it("includes real P/L when known", () => {
    const transition = buildTransitionFixture({ pnlContext: { profitState: "PROFIT", positionPlPercent: 7 } });
    const summary = buildSmartAlertSummary(transition);
    expect(summary).toContain("up 7.0%");
  });

  it("never fabricates P/L when cost basis is unknown", () => {
    const transition = buildTransitionFixture({ pnlContext: null });
    const summary = buildSmartAlertSummary(transition);
    expect(summary).not.toMatch(/up \d|down \d/i);
    expect(summary).toBe(transition.explanation);
  });

  it("never says 'sell immediately'", () => {
    const transition = buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "CONSIDER_SELLING" });
    expect(buildSmartAlertSummary(transition)).not.toMatch(/sell immediately/i);
  });
});

describe("buildSmartAlertActionLine", () => {
  it("renders the plain-language from -> to label", () => {
    const transition = buildTransitionFixture({ from: "HOLD", to: "CONSIDER_REDUCING" });
    expect(buildSmartAlertActionLine(transition)).toBe("Hold → Consider reducing");
  });
});
