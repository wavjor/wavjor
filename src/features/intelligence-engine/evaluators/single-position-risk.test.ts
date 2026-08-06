import { describe, expect, it } from "vitest";
import { evaluateSinglePositionRisk } from "@/features/intelligence-engine/evaluators/single-position-risk";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";
import type { HoldingFact } from "@/features/intelligence-engine/fact-builder";

function holdingWithWeight(weightPercent: number): HoldingFact {
  return {
    symbol: "NVDA",
    name: "NVIDIA",
    currency: "USD",
    weightPercent,
    currentPrice: 120,
    totalReturnPercent: 15,
    totalReturn: 500,
    historicalPrices: [],
  };
}

describe("evaluateSinglePositionRisk", () => {
  it("missing/below-threshold data: a small position (<20%) produces no signal", () => {
    const facts = buildMinimalFacts({ holdings: [holdingWithWeight(10)] });
    expect(evaluateSinglePositionRisk(facts)).toEqual([]);
  });

  it("boundary: exactly 20% is WATCH", () => {
    const facts = buildMinimalFacts({ holdings: [holdingWithWeight(20)] });
    const [signal] = evaluateSinglePositionRisk(facts);
    expect(signal.strength).toBe("MODERATE");
  });

  it("respects the existing SINGLE_HOLDING_RISK_THRESHOLD (30%) as the HIGH boundary", () => {
    const facts = buildMinimalFacts({ holdings: [holdingWithWeight(30)] });
    const [signal] = evaluateSinglePositionRisk(facts);
    expect(signal.strength).toBe("STRONG");
  });

  it("negative case: over 40% is VERY_HIGH", () => {
    const facts = buildMinimalFacts({ holdings: [holdingWithWeight(50)] });
    const [signal] = evaluateSinglePositionRisk(facts);
    expect(signal.strength).toBe("VERY_STRONG");
    expect(signal.direction).toBe("negative");
  });

  it("emits one signal per over-threshold holding", () => {
    const facts = buildMinimalFacts({
      holdings: [holdingWithWeight(35), { ...holdingWithWeight(25), symbol: "AMD" }],
    });
    expect(evaluateSinglePositionRisk(facts)).toHaveLength(2);
  });
});
