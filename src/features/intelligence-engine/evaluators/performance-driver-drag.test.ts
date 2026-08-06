import { describe, expect, it } from "vitest";
import { evaluatePerformanceDriver } from "@/features/intelligence-engine/evaluators/performance-driver";
import { evaluatePerformanceDrag } from "@/features/intelligence-engine/evaluators/performance-drag";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";
import type { PortfolioIntelligence } from "@/features/personal-intelligence/types";

function factsWithMovers(
  topContributors: PortfolioIntelligence["topContributors"],
  topDetractors: PortfolioIntelligence["topDetractors"],
) {
  const portfolioIntelligence: PortfolioIntelligence = {
    topContributors,
    topDetractors,
    concentration: [],
    riskObservations: [],
    healthScore: 60,
    healthLevel: "Fair",
    diversificationIndex: 50,
    riskRating: "moderate",
    generatedAt: new Date().toISOString(),
  };
  return buildMinimalFacts({ hasPortfolio: true, portfolioIntelligence });
}

describe("evaluatePerformanceDriver", () => {
  it("missing data: no contributors produces no signal", () => {
    expect(evaluatePerformanceDriver(factsWithMovers([], []))).toEqual([]);
  });

  it("positive case: real all-time gain, never labeled as 'today'", () => {
    const facts = factsWithMovers(
      [
        {
          symbol: "NVDA",
          name: "NVIDIA",
          totalReturn: 4000,
          totalReturnPercent: 25,
          weightPercent: 20,
        },
      ],
      [],
    );
    const [signal] = evaluatePerformanceDriver(facts);
    expect(signal.direction).toBe("positive");
    expect(signal.description.toLowerCase()).not.toContain("today");
    expect(signal.description.toLowerCase()).toContain("since purchase");
  });

  it("boundary: sub-1% magnitude is suppressed as not meaningful", () => {
    const facts = factsWithMovers(
      [
        {
          symbol: "NVDA",
          name: "NVIDIA",
          totalReturn: 10,
          totalReturnPercent: 0.5,
          weightPercent: 20,
        },
      ],
      [],
    );
    expect(evaluatePerformanceDriver(facts)).toEqual([]);
  });
});

describe("evaluatePerformanceDrag", () => {
  it("negative case: real all-time loss", () => {
    const facts = factsWithMovers(
      [],
      [
        {
          symbol: "TSLA",
          name: "Tesla",
          totalReturn: -3000,
          totalReturnPercent: -18,
          weightPercent: 15,
        },
      ],
    );
    const [signal] = evaluatePerformanceDrag(facts);
    expect(signal.direction).toBe("negative");
    expect(signal.evidence.some((item) => item.source.includes("topDetractors"))).toBe(true);
  });
});
