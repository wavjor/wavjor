import { describe, expect, it } from "vitest";
import { computePositionContributions } from "@/features/portfolio-intelligence/contribution";
import type { PortfolioCorrelationResult } from "@/features/portfolio-intelligence/correlation";

const CORRELATION: PortfolioCorrelationResult = {
  status: "COMPUTED",
  pairs: [{ symbolA: "AAA", symbolB: "BBB", correlation: 0.85, observationCount: 90 }],
  hiddenOverlapPairs: [{ symbolA: "AAA", symbolB: "BBB", correlation: 0.85, observationCount: 90 }],
};

describe("computePositionContributions", () => {
  it("concentration contribution mirrors the holding's own weight, sorted largest first", () => {
    const result = computePositionContributions({
      holdings: [
        { symbol: "AAA", weightPercent: 10 },
        { symbol: "BBB", weightPercent: 40 },
      ],
      correlation: CORRELATION,
      volatileSymbols: new Set(),
      concentrationGuardSymbols: new Set(),
    });
    expect(result[0].symbol).toBe("BBB");
    expect(result[0].concentrationContributionPercent).toBe(40);
  });

  it("flags high-weight, volatile, and correlated positions with named, real reasons", () => {
    const result = computePositionContributions({
      holdings: [{ symbol: "AAA", weightPercent: 25 }],
      correlation: CORRELATION,
      volatileSymbols: new Set(["AAA"]),
      concentrationGuardSymbols: new Set(["AAA"]),
    });
    expect(result[0].riskContributors).toEqual(
      expect.arrayContaining(["high-portfolio-weight", "elevated-volatility", "correlated-with:BBB"]),
    );
  });

  it("a quiet, unremarkable position has zero risk contributors — never a fabricated non-zero score", () => {
    const result = computePositionContributions({
      holdings: [{ symbol: "CCC", weightPercent: 5 }],
      correlation: { status: "COMPUTED", pairs: [], hiddenOverlapPairs: [] },
      volatileSymbols: new Set(),
      concentrationGuardSymbols: new Set(),
    });
    expect(result[0].riskContributors).toEqual([]);
  });
});
