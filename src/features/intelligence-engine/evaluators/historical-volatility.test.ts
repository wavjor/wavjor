import { describe, expect, it } from "vitest";
import { evaluateHistoricalVolatility } from "@/features/intelligence-engine/evaluators/historical-volatility";
import {
  buildMinimalFacts,
  buildSyntheticPriceSeries,
} from "@/features/intelligence-engine/test-fixtures";
import type { HoldingFact } from "@/features/intelligence-engine/fact-builder";

function holding(overrides: Partial<HoldingFact>): HoldingFact {
  return {
    symbol: "NVDA",
    name: "NVIDIA",
    currency: "USD",
    weightPercent: 20,
    currentPrice: 120,
    totalReturnPercent: 10,
    totalReturn: 500,
    historicalPrices: [],
    ...overrides,
  };
}

describe("evaluateHistoricalVolatility", () => {
  it("missing data: a holding with no/insufficient price history produces no signal (section 22's hard rule — never fake volatility)", () => {
    const facts = buildMinimalFacts({ holdings: [holding({ historicalPrices: [] })] });
    expect(evaluateHistoricalVolatility(facts)).toEqual([]);
  });

  it("normal case: a calm, low-volatility series produces no signal (NORMAL band is not a story)", () => {
    const calm = buildSyntheticPriceSeries({ days: 300, volatileDays: 0, calmSwing: 0.002 });
    const facts = buildMinimalFacts({ holdings: [holding({ historicalPrices: calm })] });
    expect(evaluateHistoricalVolatility(facts)).toEqual([]);
  });

  it("elevated/high case: a genuinely volatile recent regime produces a negative-direction signal with real evidence", () => {
    const volatile = buildSyntheticPriceSeries({
      days: 300,
      volatileDays: 25,
      volatileSwing: 0.07,
    });
    const facts = buildMinimalFacts({
      holdings: [holding({ historicalPrices: volatile, weightPercent: 30 })],
    });
    const [signal] = evaluateHistoricalVolatility(facts);
    expect(signal).toBeDefined();
    expect(signal.direction).toBe("negative");
    expect(signal.personalImpact).toBeCloseTo(30, 0);
    expect(signal.evidence.some((item) => item.metric.toLowerCase().includes("percentile"))).toBe(
      true,
    );
  });
});
