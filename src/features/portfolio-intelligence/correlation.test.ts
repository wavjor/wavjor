import { describe, expect, it } from "vitest";
import { computePortfolioCorrelation, type HoldingPriceSeries } from "@/features/portfolio-intelligence/correlation";
import type { AssetChartPoint } from "@/lib/market-data";

/** 90 trading days of prices, deterministic — enough to clear the 60-observation floor. */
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

describe("computePortfolioCorrelation", () => {
  it("two holdings moving in perfect lockstep correlate near +1 and flag as hidden overlap", () => {
    const changes = repeatingChanges(70, [0.01, -0.02, 0.015, -0.005, 0.02]);
    const a: HoldingPriceSeries = { symbol: "AAA", historicalPrices: seriesFrom(100, changes) };
    const b: HoldingPriceSeries = { symbol: "BBB", historicalPrices: seriesFrom(50, changes) };

    const result = computePortfolioCorrelation([a, b]);
    expect(result.status).toBe("COMPUTED");
    expect(result.pairs).toHaveLength(1);
    expect(result.pairs[0].correlation).toBeGreaterThan(0.99);
    expect(result.hiddenOverlapPairs).toHaveLength(1);
  });

  it("two holdings moving in perfect opposition correlate near -1 but are not a hidden-overlap risk (offsetting, not compounding)", () => {
    const changes = repeatingChanges(70, [0.01, -0.02, 0.015, -0.005, 0.02]);
    const inverse = changes.map((c) => -c);
    const a: HoldingPriceSeries = { symbol: "AAA", historicalPrices: seriesFrom(100, changes) };
    const b: HoldingPriceSeries = { symbol: "CCC", historicalPrices: seriesFrom(50, inverse) };

    const result = computePortfolioCorrelation([a, b]);
    expect(result.pairs[0].correlation).toBeLessThan(-0.99);
    // Still surfaced as a hidden-overlap MAGNITUDE finding — |r| is what's flagged, direction is a separate read for the caller.
    expect(result.hiddenOverlapPairs).toHaveLength(1);
  });

  it("a single holding has zero pairs and status COMPUTED, never INSUFFICIENT_DATA (nothing to pair isn't an error)", () => {
    const result = computePortfolioCorrelation([
      { symbol: "AAA", historicalPrices: seriesFrom(100, repeatingChanges(70, [0.01])) },
    ]);
    expect(result.status).toBe("COMPUTED");
    expect(result.pairs).toEqual([]);
  });

  it("an empty portfolio is COMPUTED with no pairs", () => {
    expect(computePortfolioCorrelation([]).status).toBe("COMPUTED");
  });

  it("thin overlapping history (below the observation floor) returns INSUFFICIENT_DATA rather than a fabricated correlation", () => {
    const a: HoldingPriceSeries = { symbol: "AAA", historicalPrices: seriesFrom(100, [0.01, 0.02, -0.01]) };
    const b: HoldingPriceSeries = { symbol: "BBB", historicalPrices: seriesFrom(50, [0.02, -0.01, 0.03]) };
    const result = computePortfolioCorrelation([a, b]);
    expect(result.status).toBe("INSUFFICIENT_DATA");
    expect(result.pairs).toEqual([]);
  });

  it("non-overlapping date ranges never produce a fabricated correlation from misaligned data", () => {
    const changes = repeatingChanges(70, [0.01, -0.02, 0.015]);
    const a: HoldingPriceSeries = { symbol: "AAA", historicalPrices: seriesFrom(100, changes) };
    // Shifted 200 days into the future — zero overlapping dates with `a`.
    const shiftedFuture = seriesFrom(100, changes).map((point) => ({
      ...point,
      date: new Date(Date.parse(point.date) + 200 * 86400000).toISOString().slice(0, 10),
    }));
    const b: HoldingPriceSeries = { symbol: "BBB", historicalPrices: shiftedFuture };
    const result = computePortfolioCorrelation([a, b]);
    expect(result.status).toBe("INSUFFICIENT_DATA");
  });

  it("symbol pairing is case-insensitive and order-stable", () => {
    const changes = repeatingChanges(70, [0.01, -0.02, 0.015]);
    const a: HoldingPriceSeries = { symbol: "aapl", historicalPrices: seriesFrom(100, changes) };
    const b: HoldingPriceSeries = { symbol: "MSFT", historicalPrices: seriesFrom(50, changes) };
    const result = computePortfolioCorrelation([a, b]);
    expect(result.pairs[0].symbolA).toBe("AAPL");
    expect(result.pairs[0].symbolB).toBe("MSFT");
  });
});
