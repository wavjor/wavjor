import { describe, expect, it } from "vitest";
import { evaluateConcentration } from "@/features/intelligence-engine/evaluators/concentration";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";
import type { PortfolioIntelligence } from "@/features/personal-intelligence/types";

function factsWithConcentration(percent: number): ReturnType<typeof buildMinimalFacts> {
  const portfolioIntelligence: PortfolioIntelligence = {
    topContributors: [],
    topDetractors: [],
    concentration: [
      {
        label: "Technology",
        percent,
        severity: percent >= 40 ? "risk" : "info",
        description: `Technology is ${percent}%`,
      },
    ],
    riskObservations: [],
    healthScore: 60,
    healthLevel: "Fair",
    diversificationIndex: 50,
    riskRating: "moderate",
    generatedAt: new Date().toISOString(),
  };
  return buildMinimalFacts({ hasPortfolio: true, portfolioIntelligence });
}

describe("evaluateConcentration", () => {
  it("missing data: no portfolio produces no signal", () => {
    const facts = buildMinimalFacts({ hasPortfolio: false });
    expect(evaluateConcentration(facts)).toEqual([]);
  });

  it("boundary: exactly 40% is HIGH/negative, not MODERATE/neutral", () => {
    const [signal] = evaluateConcentration(factsWithConcentration(40));
    expect(signal.direction).toBe("negative");
    expect(signal.strength).toBe("STRONG");
  });

  it("boundary: just under 40% is MODERATE/neutral", () => {
    const [signal] = evaluateConcentration(factsWithConcentration(39.9));
    expect(signal.direction).toBe("neutral");
    expect(signal.strength).toBe("MODERATE");
  });

  it("negative case: over 60% is VERY_HIGH/very strong", () => {
    const [signal] = evaluateConcentration(factsWithConcentration(65));
    expect(signal.strength).toBe("VERY_STRONG");
    expect(signal.personalImpact).toBeCloseTo(65, 0);
  });

  it("never claims a historical trend in its description (section 14)", () => {
    const [signal] = evaluateConcentration(factsWithConcentration(45));
    expect(signal.description.toLowerCase()).not.toMatch(/increas|decreas|trend|since last/);
  });
});
