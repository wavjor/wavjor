import { describe, expect, it } from "vitest";
import {
  MIN_CORRELATION_OVERLAP,
  MIN_OBSERVATIONS_FOR_52W,
  RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT,
  classifyRelativeStrength,
  computeBenchmarkRelativeReturn,
  computeCorrelation,
  computeMomentum,
  computePosition52W,
  computeTrailing52WeekRange,
} from "@/features/market-intelligence/metrics";
import type { AssetChartPoint } from "@/lib/market-data";

/** Sequential ISO-ish dates, oldest-first — matches `AssetChartPoint[]`'s real ordering from `lib/market-data.ts`. */
function datedSeries(prices: number[], startIndex = 0): AssetChartPoint[] {
  return prices.map((price, index) => ({
    date: `2026-01-${String(startIndex + index + 1).padStart(2, "0")}`,
    price,
  }));
}

/** A flat (zero-return) series of `length` points — deterministic zero-variance fixture. */
function flatSeries(length: number, price = 100): AssetChartPoint[] {
  return datedSeries(Array.from({ length }, () => price));
}

/** Builds a price series (cumulative product from `startPrice`) whose day-over-day returns are EXACTLY `returns` — the only reliable way to construct a series with a known, exact correlation to another series built the same way. */
function seriesFromReturns(startPrice: number, returns: number[]): AssetChartPoint[] {
  const prices = [startPrice];
  for (const r of returns) {
    prices.push(prices[prices.length - 1] * (1 + r));
  }
  return datedSeries(prices);
}

describe("computeMomentum", () => {
  it("computes the real percent return over the trailing window", () => {
    const closes = datedSeries([100, 105, 110, 121]); // 3-day window: 100 -> 121
    expect(computeMomentum(closes, 3)).toBeCloseTo(21, 5);
  });

  it("returns null when there isn't enough history for the requested window — never fabricates a result", () => {
    const closes = datedSeries([100, 105, 110]); // only 2 trading-day gaps
    expect(computeMomentum(closes, 5)).toBeNull();
  });

  it("returns null for a non-positive window", () => {
    expect(computeMomentum(datedSeries([100, 105]), 0)).toBeNull();
  });

  it("is deterministic — the same input always produces the same output", () => {
    const closes = datedSeries([100, 102, 98, 107, 111, 103]);
    expect(computeMomentum(closes, 5)).toBe(computeMomentum(closes, 5));
  });
});

describe("computeTrailing52WeekRange + computePosition52W", () => {
  it("derives a real high/low from real close history", () => {
    const closes = datedSeries(
      Array.from({ length: MIN_OBSERVATIONS_FOR_52W }, (_, i) => 100 + (i % 10)),
    );
    const range = computeTrailing52WeekRange(closes);
    expect(range).toEqual({ low: 100, high: 109 });
  });

  it("returns null below the minimum observation floor — never a fabricated range from a handful of days", () => {
    const closes = datedSeries([100, 101, 102]);
    expect(computeTrailing52WeekRange(closes)).toBeNull();
  });

  it("0 = at/below the low, 1 = at/above the high", () => {
    expect(computePosition52W(50, 50, 150)).toBe(0);
    expect(computePosition52W(150, 50, 150)).toBe(1);
    expect(computePosition52W(100, 50, 150)).toBe(0.5);
  });

  it("clamps a current price outside the derived range rather than returning <0 or >1", () => {
    expect(computePosition52W(10, 50, 150)).toBe(0);
    expect(computePosition52W(200, 50, 150)).toBe(1);
  });

  it("handles an equal/degenerate range safely — null, never a divide-by-zero", () => {
    expect(computePosition52W(100, 100, 100)).toBeNull();
    expect(computePosition52W(100, 150, 50)).toBeNull(); // inverted range
  });

  it("handles a missing bound safely", () => {
    expect(computePosition52W(100, null, 150)).toBeNull();
    expect(computePosition52W(100, 50, null)).toBeNull();
  });
});

describe("computeBenchmarkRelativeReturn", () => {
  it("computes asset return minus benchmark return over the exact same calendar dates", () => {
    const asset = datedSeries([100, 102, 104, 110]); // day1..day4, +10% over 3 days
    const benchmark = datedSeries([200, 201, 202, 204]); // +2% over the same 3 days
    const result = computeBenchmarkRelativeReturn(asset, benchmark, 3);
    expect(result).not.toBeNull();
    expect(result!.assetReturn).toBeCloseTo(10, 5);
    expect(result!.benchmarkReturn).toBeCloseTo(2, 5);
    expect(result!.relativeReturn).toBeCloseTo(8, 5);
  });

  it("never silently compares two different date windows — returns null when the benchmark has no price on the asset's exact start/end date", () => {
    const asset = datedSeries([100, 102, 104, 110]); // dates 2026-01-01..04
    // Benchmark series shifted by one day (2026-01-02..05) — no exact overlap
    // with the asset's day1 (start) or day4 (end).
    const benchmark = datedSeries([200, 201, 202, 204], 1);
    expect(computeBenchmarkRelativeReturn(asset, benchmark, 3)).toBeNull();
  });

  it("returns null when the asset itself lacks enough history for the window", () => {
    const asset = datedSeries([100, 102]);
    const benchmark = datedSeries([200, 201, 202, 204]);
    expect(computeBenchmarkRelativeReturn(asset, benchmark, 3)).toBeNull();
  });
});

describe("computeCorrelation", () => {
  it("returns +1 for two perfectly co-moving return series", () => {
    const prices = Array.from(
      { length: MIN_CORRELATION_OVERLAP + 1 },
      (_, i) => 100 * (1 + 0.01 * (i % 2 === 0 ? 1 : -1)),
    );
    const a = datedSeries(prices);
    const b = datedSeries(prices); // identical series -> correlation 1
    expect(computeCorrelation(a, b)).toBeCloseTo(1, 5);
  });

  it("returns -1 for two return series that are exact negations of each other", () => {
    const returns = Array.from({ length: MIN_CORRELATION_OVERLAP + 5 }, (_, i) =>
      i % 2 === 0 ? 0.02 : -0.015,
    );
    const a = seriesFromReturns(100, returns);
    const b = seriesFromReturns(
      200,
      returns.map((r) => -r),
    );
    expect(computeCorrelation(a, b)).toBeCloseTo(-1, 5);
  });

  it("returns null below the minimum overlapping sample — insufficient, never a weak/misleading coefficient", () => {
    const short = datedSeries([100, 101, 99, 102]);
    expect(computeCorrelation(short, short)).toBeNull();
  });

  it("returns null for a zero-variance (flat) input series — undefined correlation, never silently 0", () => {
    const flat = flatSeries(MIN_CORRELATION_OVERLAP + 5);
    const moving = datedSeries(
      Array.from({ length: MIN_CORRELATION_OVERLAP + 5 }, (_, i) => 100 + i),
    );
    expect(computeCorrelation(flat, moving)).toBeNull();
  });

  it("is always bounded to [-1, 1]", () => {
    const prices = Array.from(
      { length: MIN_CORRELATION_OVERLAP + 1 },
      (_, i) => 100 * (1 + 0.02 * (i % 2 === 0 ? 1 : -1)),
    );
    const a = datedSeries(prices);
    const b = datedSeries(prices);
    const result = computeCorrelation(a, b);
    expect(result).not.toBeNull();
    expect(result!).toBeLessThanOrEqual(1);
    expect(result!).toBeGreaterThanOrEqual(-1);
  });

  it("is deterministic — the same input always produces the same output", () => {
    const a = datedSeries(
      Array.from({ length: MIN_CORRELATION_OVERLAP + 3 }, (_, i) => 100 + Math.sin(i) * 5),
    );
    const b = datedSeries(
      Array.from({ length: MIN_CORRELATION_OVERLAP + 3 }, (_, i) => 200 + Math.cos(i) * 3),
    );
    expect(computeCorrelation(a, b)).toBe(computeCorrelation(a, b));
  });

  it("only aligns on overlapping real dates, ignoring non-overlapping ones", () => {
    const a = datedSeries(Array.from({ length: MIN_CORRELATION_OVERLAP + 10 }, (_, i) => 100 + i));
    // Same dates for the first MIN_CORRELATION_OVERLAP + 5 points, then diverges to
    // dates that don't exist in `a` at all — those extra points must never be used.
    const bPrices = Array.from({ length: MIN_CORRELATION_OVERLAP + 5 }, (_, i) => 100 + i);
    const b = datedSeries(bPrices);
    expect(computeCorrelation(a, b)).toBeCloseTo(1, 5);
  });
});

describe("classifyRelativeStrength (Market Intelligence V2 Phase 2)", () => {
  it("classifies a clearly positive excess return as OUTPERFORMING (test #6)", () => {
    expect(classifyRelativeStrength(RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT + 0.01)).toBe(
      "OUTPERFORMING",
    );
    expect(classifyRelativeStrength(10)).toBe("OUTPERFORMING");
  });

  it("classifies a clearly negative excess return as UNDERPERFORMING (test #7)", () => {
    expect(classifyRelativeStrength(-RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT - 0.01)).toBe(
      "UNDERPERFORMING",
    );
    expect(classifyRelativeStrength(-10)).toBe("UNDERPERFORMING");
  });

  it("classifies an excess return within the aligned band (inclusive) as NEUTRAL", () => {
    expect(classifyRelativeStrength(0)).toBe("NEUTRAL");
    expect(classifyRelativeStrength(RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT)).toBe("NEUTRAL");
    expect(classifyRelativeStrength(-RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT)).toBe("NEUTRAL");
  });

  it("fails closed to null when the excess return itself is unavailable — never silently NEUTRAL (test #8)", () => {
    expect(classifyRelativeStrength(null)).toBeNull();
  });

  it("classification is a pure read of the already-computed excess return — never a second computation (test #10 — raw value retained upstream)", () => {
    const asset = seriesFromReturns(100, [0.01, 0.02, -0.005, 0.03, 0.015]);
    const benchmark = seriesFromReturns(100, [0.001, 0.001, 0.001, 0.001, 0.001]);
    const relative = computeBenchmarkRelativeReturn(asset, benchmark, 5);
    expect(relative).not.toBeNull();
    // classifyRelativeStrength consumes the exact relativeReturn value
    // computeBenchmarkRelativeReturn already produced, no re-derivation.
    expect(classifyRelativeStrength(relative!.relativeReturn)).toBe(
      relative!.relativeReturn > RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT
        ? "OUTPERFORMING"
        : relative!.relativeReturn < -RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT
          ? "UNDERPERFORMING"
          : "NEUTRAL",
    );
  });
});
