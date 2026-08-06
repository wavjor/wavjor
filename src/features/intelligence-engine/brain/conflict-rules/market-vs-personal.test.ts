import { describe, expect, it } from "vitest";
import { detectMarketVsPersonalConflicts } from "@/features/intelligence-engine/brain/conflict-rules/market-vs-personal";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("detectMarketVsPersonalConflicts", () => {
  it("returns [] without both a market and a personal signal", () => {
    const market = buildSignal({ evaluator: "market-environment", direction: "positive" });
    expect(detectMarketVsPersonalConflicts([market])).toEqual([]);
  });

  it("pairs disagreeing market/personal directions", () => {
    const market = buildSignal({
      evaluator: "market-environment",
      direction: "positive",
      entity: { type: "market-index", symbol: null, label: "S&P 500" },
    });
    const personal = buildSignal({
      evaluator: "portfolio-health",
      direction: "negative",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const [finding] = detectMarketVsPersonalConflicts([market, personal]);
    expect(finding.conflictKind).toBe("market-vs-personal");
    expect(finding.signalIds).toEqual([market.id, personal.id]);
  });

  it("does not pair agreeing directions", () => {
    const market = buildSignal({ evaluator: "market-environment", direction: "positive" });
    const personal = buildSignal({ evaluator: "portfolio-health", direction: "positive" });
    expect(detectMarketVsPersonalConflicts([market, personal])).toEqual([]);
  });

  it("ignores neutral market or personal signals", () => {
    const neutralMarket = buildSignal({ evaluator: "market-environment", direction: "neutral" });
    const personal = buildSignal({ evaluator: "portfolio-health", direction: "negative" });
    expect(detectMarketVsPersonalConflicts([neutralMarket, personal])).toEqual([]);

    const market = buildSignal({ evaluator: "market-environment", direction: "positive" });
    const neutralPersonal = buildSignal({ evaluator: "performance-drag", direction: "neutral" });
    expect(detectMarketVsPersonalConflicts([market, neutralPersonal])).toEqual([]);
  });
});
