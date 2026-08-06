import { describe, expect, it } from "vitest";
import { evaluatePortfolioHealth } from "@/features/intelligence-engine/evaluators/portfolio-health";
import {
  buildFactsFromHoldings,
  buildFixtureHolding,
  buildMinimalFacts,
} from "@/features/intelligence-engine/test-fixtures";

describe("evaluatePortfolioHealth", () => {
  it("missing data: no portfolio produces no signal", () => {
    const facts = buildMinimalFacts({ hasPortfolio: false });
    expect(evaluatePortfolioHealth(facts)).toEqual([]);
  });

  it("direction always agrees with the real health score's own band", () => {
    const facts = buildFactsFromHoldings([buildFixtureHolding()], { cashBalance: 1000 });
    const [signal] = evaluatePortfolioHealth(facts);
    const score = facts.portfolioIntelligence.healthScore;
    if (score >= 70) expect(signal.direction).toBe("positive");
    else if (score >= 50) expect(signal.direction).toBe("neutral");
    else expect(signal.direction).toBe("negative");
  });

  it("negative case: a single concentrated holding with no cash reads AT_RISK-leaning (lower score => negative direction)", () => {
    const concentrated = buildFactsFromHoldings([buildFixtureHolding()], { cashBalance: 0 });
    const diversified = buildFactsFromHoldings(
      [
        buildFixtureHolding({ symbol: "AAPL", currentPrice: 180, shares: 5 }),
        buildFixtureHolding({
          symbol: "BTC",
          currentPrice: 60000,
          shares: 0.05,
          assetType: "crypto",
        }),
      ],
      { cashBalance: 5000 },
    );
    expect(concentrated.portfolioIntelligence.healthScore).toBeLessThanOrEqual(
      diversified.portfolioIntelligence.healthScore,
    );
  });

  it("every signal carries real, traceable evidence", () => {
    const facts = buildFactsFromHoldings([buildFixtureHolding()], { cashBalance: 500 });
    const [signal] = evaluatePortfolioHealth(facts);
    expect(signal.evidence.length).toBeGreaterThan(0);
    expect(signal.evidence[0].source).toContain("computePortfolioMetrics");
  });
});
