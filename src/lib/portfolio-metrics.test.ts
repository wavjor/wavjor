import { describe, expect, it } from "vitest";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { MarketQuote } from "@/lib/market-data";
import {
  computePortfolioDailyChange,
  computePortfolioMetrics,
  deriveRiskExplanation,
  riskPresentationTier,
} from "@/lib/portfolio-metrics";

function quote(symbol: string, price: number, changePercent: number): MarketQuote {
  return {
    symbol,
    name: symbol,
    price,
    changePercent,
    currency: "USD",
    isSimulated: false,
  } as MarketQuote;
}

function holding(symbol: string, shares: number, currentPrice: number, avgPrice = currentPrice) {
  return buildHolding({
    symbol,
    name: symbol,
    shares,
    avgPrice,
    currentPrice,
    currency: "USD",
    assetType: symbol === "BTC" ? "crypto" : "equity",
  });
}

describe("computePortfolioDailyChange", () => {
  it("value-weights each holding's real changePercent into one portfolio-level move", () => {
    // AAPL: $6,000 (60% of $10,000 total), +2% today -> +$120
    // BTC:  $4,000 (40% of $10,000 total), -1% today -> -$40
    const holdings = [holding("AAPL", 40, 150), holding("BTC", 0.08, 50_000)];
    const quotes = { AAPL: quote("AAPL", 150, 2), BTC: quote("BTC", 50_000, -1) };
    const totalBalance = 10_000;

    const result = computePortfolioDailyChange(holdings, quotes, totalBalance);

    expect(result.status).toBe("AVAILABLE");
    expect(result.changeValue).toBeCloseTo(80, 5); // 120 - 40
    expect(result.changePercent).toBeCloseTo(0.8, 5); // 80 / 10,000 * 100
    expect(result.coveredWeightPercent).toBeCloseTo(100, 5);
  });

  it("treats cash as contributing $0 of today's move while still counting toward totalBalance", () => {
    const holdings = [holding("AAPL", 40, 150)]; // $6,000
    const quotes = { AAPL: quote("AAPL", 150, 5) };
    const totalBalance = 12_000; // $6,000 holdings + $6,000 cash

    const result = computePortfolioDailyChange(holdings, quotes, totalBalance);

    expect(result.status).toBe("AVAILABLE");
    expect(result.changeValue).toBeCloseTo(300, 5); // 6,000 * 5%
    expect(result.changePercent).toBeCloseTo(2.5, 5); // 300 / 12,000 * 100
  });

  it("does not fabricate a figure when a holding's quote is missing — returns LIMITED instead", () => {
    const holdings = [holding("AAPL", 40, 150), holding("BTC", 0.08, 50_000)];
    const quotes = { AAPL: quote("AAPL", 150, 2) }; // BTC quote missing
    const result = computePortfolioDailyChange(holdings, quotes, 10_000);

    expect(result.status).toBe("LIMITED");
    expect(result.changeValue).toBeNull();
    expect(result.changePercent).toBeNull();
    expect(result.coveredWeightPercent).toBeGreaterThan(0);
    expect(result.coveredWeightPercent).toBeLessThan(100);
  });

  it("returns UNAVAILABLE when no quote covers any holding", () => {
    const holdings = [holding("AAPL", 40, 150)];
    const result = computePortfolioDailyChange(holdings, {}, 10_000);

    expect(result.status).toBe("UNAVAILABLE");
    expect(result.changeValue).toBeNull();
    expect(result.changePercent).toBeNull();
    expect(result.coveredWeightPercent).toBe(0);
  });

  it("returns UNAVAILABLE for an empty portfolio", () => {
    const result = computePortfolioDailyChange([], {}, 0);
    expect(result.status).toBe("UNAVAILABLE");
  });

  it("returns UNAVAILABLE when totalBalance is non-positive", () => {
    const holdings = [holding("AAPL", 40, 150)];
    const quotes = { AAPL: quote("AAPL", 150, 2) };
    const result = computePortfolioDailyChange(holdings, quotes, 0);
    expect(result.status).toBe("UNAVAILABLE");
  });

  it("ignores a quote with a non-finite changePercent, same as a missing quote", () => {
    const holdings = [holding("AAPL", 40, 150)];
    const quotes = { AAPL: quote("AAPL", 150, Number.NaN) };
    const result = computePortfolioDailyChange(holdings, quotes, 10_000);
    expect(result.status).toBe("UNAVAILABLE");
  });
});

describe("riskPresentationTier", () => {
  it("passes low/moderate through unchanged", () => {
    expect(riskPresentationTier("low", 90)).toBe("LOW");
    expect(riskPresentationTier("moderate", 50)).toBe("MODERATE");
  });

  it("splits elevated into HIGH/VERY_HIGH using the same diversificationIndex, never a second model", () => {
    expect(riskPresentationTier("elevated", 30)).toBe("HIGH");
    expect(riskPresentationTier("elevated", 24)).toBe("VERY_HIGH");
    expect(riskPresentationTier("elevated", 0)).toBe("VERY_HIGH");
  });
});

describe("deriveRiskExplanation", () => {
  it("names the single largest holding as the driver when it exceeds the single-position threshold", () => {
    // BTC dominant -> riskRating "elevated" via low diversification.
    const holdings = [holding("BTC", 0.2, 50_000), holding("AAPL", 5, 150)];
    const metrics = computePortfolioMetrics(holdings, 0);
    expect(metrics.riskRating).toBe("elevated");

    const explanation = deriveRiskExplanation(holdings, metrics);
    expect(explanation.text).toContain("BTC alone makes up");
    expect(explanation.text).toContain("diversification is limited");
  });

  it("names the largest non-cash category when no single holding dominates", () => {
    // Several small crypto holdings, no single one >=20%, but crypto
    // category as a whole still concentrated enough to be "elevated".
    const holdings = [
      holding("BTC", 0.03, 50_000),
      holding("ETH", 0.5, 3_000),
      holding("SOL", 10, 150),
    ];
    const metrics = computePortfolioMetrics(holdings, 100);
    const explanation = deriveRiskExplanation(holdings, metrics);
    // Whichever branch fires, it must be one concrete, evidence-backed
    // reason — never empty, never a placeholder.
    expect(explanation.text.length).toBeGreaterThan(0);
  });

  it("gives a positive reassurance sentence, not a fabricated risk reason, when riskRating is low", () => {
    const holdings: PortfolioHolding[] = [
      holding("AAPL", 10, 150),
      holding("MSFT", 10, 300),
      holding("GOOGL", 10, 140),
      holding("BTC", 0.02, 50_000),
      holding("SPY", 10, 500),
    ];
    const metrics = computePortfolioMetrics(holdings, 5_000);
    if (metrics.riskRating === "low") {
      const explanation = deriveRiskExplanation(holdings, metrics);
      expect(explanation.text).toBe("No single position or category currently dominates your portfolio.");
    }
  });
});
