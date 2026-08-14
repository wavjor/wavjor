import { describe, expect, it } from "vitest";
import { computePortfolioRiskModel } from "@/features/portfolio-intelligence/risk-model";
import type { PortfolioCorrelationResult } from "@/features/portfolio-intelligence/correlation";

const NO_OVERLAP: PortfolioCorrelationResult = { status: "COMPUTED", pairs: [], hiddenOverlapPairs: [] };
const ONE_OVERLAP: PortfolioCorrelationResult = {
  status: "COMPUTED",
  pairs: [{ symbolA: "AAA", symbolB: "BBB", correlation: 0.9, observationCount: 100 }],
  hiddenOverlapPairs: [{ symbolA: "AAA", symbolB: "BBB", correlation: 0.9, observationCount: 100 }],
};

describe("computePortfolioRiskModel", () => {
  it("low concentration, no overlap, no volatility -> LOW", () => {
    const model = computePortfolioRiskModel({
      concentrationRiskRating: "low",
      correlation: NO_OVERLAP,
      volatileHoldingCount: 0,
      holdingCount: 5,
    });
    expect(model.band).toBe("LOW");
  });

  it("elevated concentration alone -> MODERATE", () => {
    const model = computePortfolioRiskModel({
      concentrationRiskRating: "elevated",
      correlation: NO_OVERLAP,
      volatileHoldingCount: 0,
      holdingCount: 5,
    });
    expect(model.band).toBe("MODERATE");
  });

  it("elevated concentration + hidden overlap -> ELEVATED", () => {
    const model = computePortfolioRiskModel({
      concentrationRiskRating: "elevated",
      correlation: ONE_OVERLAP,
      volatileHoldingCount: 0,
      holdingCount: 5,
    });
    expect(model.band).toBe("ELEVATED");
    expect(model.hiddenOverlapCount).toBe(1);
  });

  it("elevated concentration + overlap + majority-volatile holdings -> HIGH", () => {
    const model = computePortfolioRiskModel({
      concentrationRiskRating: "elevated",
      correlation: ONE_OVERLAP,
      volatileHoldingCount: 3,
      holdingCount: 5,
    });
    expect(model.band).toBe("HIGH");
  });

  it("never fabricates a numeric VaR-style field", () => {
    const model = computePortfolioRiskModel({
      concentrationRiskRating: "low",
      correlation: NO_OVERLAP,
      volatileHoldingCount: 0,
      holdingCount: 0,
    });
    expect(model).not.toHaveProperty("valueAtRisk");
    expect(model).not.toHaveProperty("var");
  });

  it("zero holdings never crashes on the volatile-share division", () => {
    const model = computePortfolioRiskModel({
      concentrationRiskRating: "low",
      correlation: NO_OVERLAP,
      volatileHoldingCount: 0,
      holdingCount: 0,
    });
    expect(model.band).toBe("LOW");
  });
});
