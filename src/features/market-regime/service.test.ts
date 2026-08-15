import { describe, expect, it } from "vitest";
import { classifyMarketRegime } from "@/features/market-regime/service";
import type { AssetChartPoint } from "@/features/market-regime/types";

function closesFrom(prices: number[], startDate = "2026-01-01"): AssetChartPoint[] {
  const start = new Date(startDate);
  return prices.map((price, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return { date: d.toISOString().slice(0, 10), price };
  });
}

describe("classifyMarketRegime — trend", () => {
  it("classifies a real >5% rally as TREND_UP", () => {
    const closes = closesFrom(Array.from({ length: 60 }, (_, i) => 100 + i)); // 100 -> 159, +59%
    const result = classifyMarketRegime({ closes, now: closes[closes.length - 1].date, indexSymbol: "SPX" });
    expect(result.trend).toBe("TREND_UP");
    expect(result.totalReturnPercent).toBeGreaterThan(5);
  });

  it("classifies a real >5% decline as TREND_DOWN", () => {
    const closes = closesFrom(Array.from({ length: 60 }, (_, i) => 200 - i));
    const result = classifyMarketRegime({ closes, now: closes[closes.length - 1].date, indexSymbol: "SPX" });
    expect(result.trend).toBe("TREND_DOWN");
  });

  it("classifies a flat series as RANGE", () => {
    const closes = closesFrom(Array.from({ length: 60 }, () => 100));
    const result = classifyMarketRegime({ closes, now: closes[closes.length - 1].date, indexSymbol: "SPX" });
    expect(result.trend).toBe("RANGE");
  });

  it("returns null totalReturnPercent (never a fabricated number) with fewer than 2 point-in-time closes", () => {
    const closes = closesFrom([100]);
    const result = classifyMarketRegime({ closes, now: closes[0].date, indexSymbol: "SPX" });
    expect(result.totalReturnPercent).toBeNull();
    expect(result.trend).toBe("RANGE"); // honest fallback, not a guess
  });
});

describe("classifyMarketRegime — volatility", () => {
  it("classifies a genuinely calm series as LOW_VOL", () => {
    const closes = closesFrom(Array.from({ length: 20 }, (_, i) => 100 + (i % 2 === 0 ? 0.05 : -0.05)));
    const result = classifyMarketRegime({ closes, now: closes[closes.length - 1].date, indexSymbol: "SPX" });
    expect(result.volatility).toBe("LOW_VOL");
  });

  it("classifies a genuinely wild series as HIGH_VOL", () => {
    const prices = [100];
    for (let i = 0; i < 19; i += 1) {
      prices.push(prices[prices.length - 1] * (i % 2 === 0 ? 1.08 : 0.92));
    }
    const closes = closesFrom(prices);
    const result = classifyMarketRegime({ closes, now: closes[closes.length - 1].date, indexSymbol: "SPX" });
    expect(result.volatility).toBe("HIGH_VOL");
  });
});

describe("classifyMarketRegime — future-leakage safety", () => {
  it("a close dated AFTER `now` never influences the classification", () => {
    const closes = closesFrom(Array.from({ length: 60 }, (_, i) => 100 + i)); // steady real rally through day 60
    const now = closes[40].date; // pretend "today" is day 40

    const withoutFuture = classifyMarketRegime({
      closes: closes.slice(0, 41),
      now,
      indexSymbol: "SPX",
    });
    const withFutureLeakedIn = classifyMarketRegime({
      closes, // the full 60-day series, including days 41-60 which haven't "happened" yet at `now`
      now,
      indexSymbol: "SPX",
    });

    expect(withFutureLeakedIn).toEqual(withoutFuture);
  });

  it("a wildly different future doesn't change the point-in-time trend call even when it WOULD flip the naive full-series answer", () => {
    // Real, calm trend through day 40; then a fabricated future crash. If
    // future data leaked in, this would misclassify day 40 as TREND_DOWN.
    const calmPrices = Array.from({ length: 41 }, () => 100);
    const fakeFutureCrash = Array.from({ length: 19 }, (_, i) => 100 - i * 5);
    const closes = closesFrom([...calmPrices, ...fakeFutureCrash]);
    const now = closes[40].date;

    const result = classifyMarketRegime({ closes, now, indexSymbol: "SPX" });

    expect(result.trend).toBe("RANGE");
  });

  it("closes are re-sorted defensively even if the caller passes them out of order", () => {
    const closes = closesFrom(Array.from({ length: 10 }, (_, i) => 100 + i));
    const shuffled = [...closes].reverse();
    const inOrder = classifyMarketRegime({ closes, now: closes[9].date, indexSymbol: "SPX" });
    const outOfOrder = classifyMarketRegime({ closes: shuffled, now: closes[9].date, indexSymbol: "SPX" });
    expect(outOfOrder).toEqual(inOrder);
  });
});
