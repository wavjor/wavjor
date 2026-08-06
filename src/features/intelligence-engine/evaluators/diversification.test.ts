import { describe, expect, it } from "vitest";
import { evaluateDiversification } from "@/features/intelligence-engine/evaluators/diversification";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";
import type { PortfolioIntelligence } from "@/features/personal-intelligence/types";

function factsWithIndex(diversificationIndex: number) {
  const portfolioIntelligence: PortfolioIntelligence = {
    topContributors: [],
    topDetractors: [],
    concentration: [],
    riskObservations: [],
    healthScore: 60,
    healthLevel: "Fair",
    diversificationIndex,
    riskRating: "moderate",
    generatedAt: new Date().toISOString(),
  };
  return buildMinimalFacts({ hasPortfolio: true, portfolioIntelligence });
}

describe("evaluateDiversification", () => {
  it("missing data: no portfolio produces no signal", () => {
    expect(evaluateDiversification(buildMinimalFacts({ hasPortfolio: false }))).toEqual([]);
  });

  it("positive case: index >= 80 is STRONG/positive", () => {
    const [signal] = evaluateDiversification(factsWithIndex(85));
    expect(signal.direction).toBe("positive");
  });

  it("negative case: index below 40 is CONCENTRATED/negative", () => {
    const [signal] = evaluateDiversification(factsWithIndex(25));
    expect(signal.direction).toBe("negative");
    expect(signal.personalImpact).toBeGreaterThan(50);
  });

  it("boundary: exactly 40 is LIMITED/neutral, not CONCENTRATED", () => {
    const [signal] = evaluateDiversification(factsWithIndex(40));
    expect(signal.direction).toBe("neutral");
  });

  it("never uses forward-looking/predictive language (section 17)", () => {
    const [signal] = evaluateDiversification(factsWithIndex(30));
    expect(signal.description.toLowerCase()).not.toMatch(/will|predict|forecast/);
  });
});
