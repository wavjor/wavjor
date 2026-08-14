import { describe, expect, it } from "vitest";
import { assessOpportunityPortfolioFit } from "@/features/portfolio-intelligence/opportunity-fit";
import type { HoldingPriceSeries } from "@/features/portfolio-intelligence/correlation";
import type { AssetChartPoint } from "@/lib/market-data";

function seriesFrom(startPrice: number, dailyChanges: number[]): AssetChartPoint[] {
  const points: AssetChartPoint[] = [];
  let price = startPrice;
  const base = new Date("2026-01-01T00:00:00.000Z").getTime();
  for (let i = 0; i < dailyChanges.length; i += 1) {
    price = price * (1 + dailyChanges[i]);
    points.push({ date: new Date(base + i * 86400000).toISOString().slice(0, 10), price });
  }
  return points;
}
function repeatingChanges(count: number, pattern: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) out.push(pattern[i % pattern.length]);
  return out;
}

describe("assessOpportunityPortfolioFit", () => {
  it("a strong setup that would increase active portfolio concentration is INCREASES_CONCENTRATION, never GOOD_FIT", () => {
    const result = assessOpportunityPortfolioFit({
      candidate: { symbol: "NVDA", historicalPrices: [] },
      existingHoldings: [],
      isConcentrationActive: true,
    });
    expect(result.status).toBe("INCREASES_CONCENTRATION");
  });

  it("no existing holdings to compare against is GOOD_FIT (nothing to overlap with)", () => {
    const result = assessOpportunityPortfolioFit({
      candidate: { symbol: "NVDA", historicalPrices: [] },
      existingHoldings: [],
      isConcentrationActive: false,
    });
    expect(result.status).toBe("GOOD_FIT");
  });

  it("a candidate highly correlated with an existing holding is HIGHLY_CORRELATED_WITH_HOLDINGS, names the holding, and never touches objective quality", () => {
    const changes = repeatingChanges(70, [0.01, -0.02, 0.015, -0.005, 0.02]);
    const candidate: HoldingPriceSeries = { symbol: "NVDA", historicalPrices: seriesFrom(100, changes) };
    const existing: HoldingPriceSeries = { symbol: "AAPL", historicalPrices: seriesFrom(50, changes) };

    const result = assessOpportunityPortfolioFit({
      candidate,
      existingHoldings: [existing],
      isConcentrationActive: false,
    });
    expect(result.status).toBe("HIGHLY_CORRELATED_WITH_HOLDINGS");
    expect(result.correlatedHoldings).toEqual(["AAPL"]);
    expect(result).not.toHaveProperty("setupQualityBand");
  });

  it("insufficient price history is UNKNOWN, never a guessed fit", () => {
    const result = assessOpportunityPortfolioFit({
      candidate: { symbol: "NVDA", historicalPrices: seriesFrom(100, [0.01, 0.02]) },
      existingHoldings: [{ symbol: "AAPL", historicalPrices: seriesFrom(50, [0.01, -0.02]) }],
      isConcentrationActive: false,
    });
    expect(result.status).toBe("UNKNOWN");
  });
});
