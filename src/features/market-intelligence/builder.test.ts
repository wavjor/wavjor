import { describe, expect, it } from "vitest";
import {
  buildMarketFacts,
  type MarketFactHoldingInput,
} from "@/features/market-intelligence/builder";
import type { AssetChartPoint } from "@/lib/market-data";

const NOW = "2026-06-15T12:00:00.000Z";

function datedSeries(length: number, seed = 100): AssetChartPoint[] {
  const points: AssetChartPoint[] = [];
  let price = seed;
  const start = new Date("2024-01-01T00:00:00.000Z");
  for (let i = 0; i < length; i += 1) {
    // A gentle, non-flat deterministic drift so every rolling window has
    // real (non-zero) variance — never `Math.random()`.
    price = price * (1 + 0.001 * Math.sin(i / 3));
    const date = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    points.push({ date, price });
  }
  return points;
}

function holding(
  symbol: string,
  historicalPrices: AssetChartPoint[],
  currentPrice?: number,
): MarketFactHoldingInput {
  return {
    symbol,
    currentPrice: currentPrice ?? historicalPrices[historicalPrices.length - 1]?.price ?? 100,
    historicalPrices,
  };
}

describe("buildMarketFacts — propagation from already-fetched history, no new I/O", () => {
  it("emits MOMENTUM facts for every window with enough history, and skips windows that don't", () => {
    // 130 real observations: enough for 5D/20D/60D/120D momentum, not enough
    // for the volatility floor (20 + 60 = 80 is met, so volatility *does*
    // apply here too — chosen deliberately to exercise both).
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(130))],
      benchmark: null,
      observedAt: NOW,
    });

    const momentum = facts.filter((f) => f.factType === "MOMENTUM" && f.assetSymbol === "AAPL");
    expect(momentum.map((f) => f.window).sort()).toEqual(["120D", "20D", "5D", "60D"].sort());
  });

  it("never fabricates a MOMENTUM fact for a window the history can't support", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(3))], // short of even 5D+1 = 6 observations
      benchmark: null,
      observedAt: NOW,
    });
    expect(facts.filter((f) => f.factType === "MOMENTUM")).toEqual([]);
  });

  it("emits a POSITION_52W fact derived from real close history, bounded to [0, 1]", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(260))],
      benchmark: null,
      observedAt: NOW,
    });
    const position = facts.find((f) => f.factType === "POSITION_52W");
    expect(position).toBeDefined();
    expect(position!.value).toBeGreaterThanOrEqual(0);
    expect(position!.value).toBeLessThanOrEqual(1);
  });

  it("exposes the existing historical-volatility computation as VOLATILITY/VOLATILITY_PERCENTILE facts, reusing evaluators/shared.ts's own function", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(150))],
      benchmark: null,
      observedAt: NOW,
    });
    expect(facts.some((f) => f.factType === "VOLATILITY")).toBe(true);
    expect(facts.some((f) => f.factType === "VOLATILITY_PERCENTILE")).toBe(true);
  });

  it("emits no BENCHMARK_RELATIVE_RETURN/CORRELATION facts when no benchmark data is available — never computed against a fabricated series", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(150))],
      benchmark: null,
      observedAt: NOW,
    });
    expect(facts.filter((f) => f.factType === "BENCHMARK_RELATIVE_RETURN")).toEqual([]);
    expect(facts.filter((f) => f.factType === "CORRELATION")).toEqual([]);
  });

  it("emits BENCHMARK_RELATIVE_RETURN and CORRELATION facts, tagged with the benchmark symbol, when benchmark data is available", () => {
    const closes = datedSeries(150);
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", closes)],
      benchmark: { symbol: "SPX", closes: datedSeries(150, 4000) },
      observedAt: NOW,
    });
    const relative = facts.filter((f) => f.factType === "BENCHMARK_RELATIVE_RETURN");
    const correlation = facts.filter((f) => f.factType === "CORRELATION");
    expect(relative.length).toBeGreaterThan(0);
    expect(relative.every((f) => f.benchmarkSymbol === "SPX")).toBe(true);
    expect(correlation).toHaveLength(1);
    expect(correlation[0].benchmarkSymbol).toBe("SPX");
  });

  it("never emits a full NxN holding-vs-holding correlation set — only asset-vs-benchmark", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(150)), holding("MSFT", datedSeries(150, 300))],
      benchmark: { symbol: "SPX", closes: datedSeries(150, 4000) },
      observedAt: NOW,
    });
    const correlation = facts.filter((f) => f.factType === "CORRELATION");
    // One per holding (vs. the benchmark), never one per holding PAIR.
    expect(correlation).toHaveLength(2);
    expect(correlation.map((f) => f.assetSymbol).sort()).toEqual(["AAPL", "MSFT"]);
  });

  it("handles an empty holdings list safely", () => {
    expect(buildMarketFacts({ holdings: [], benchmark: null, observedAt: NOW })).toEqual([]);
  });
});

describe("buildMarketFacts — MarketFact identity stability (Phase 5A Unified Insight dedup prep)", () => {
  it("the same (symbol, factType, window, benchmark) on the same calendar day always produces the same fact id", () => {
    const closes = datedSeries(130);
    const first = buildMarketFacts({
      holdings: [holding("AAPL", closes)],
      benchmark: null,
      observedAt: NOW,
    });
    const second = buildMarketFacts({
      holdings: [holding("AAPL", closes)],
      benchmark: null,
      // Same calendar date, different time-of-day — identity must not change.
      observedAt: "2026-06-15T23:59:59.000Z",
    });

    const firstIds = first.map((f) => f.id).sort();
    const secondIds = second.map((f) => f.id).sort();
    expect(firstIds).toEqual(secondIds);
  });

  it("every fact id is unique within one build (no two distinct facts collide)", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(150))],
      benchmark: { symbol: "SPX", closes: datedSeries(150, 4000) },
      observedAt: NOW,
    });
    const ids = facts.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("a different calendar day produces a different fact id", () => {
    const closes = datedSeries(130);
    const first = buildMarketFacts({
      holdings: [holding("AAPL", closes)],
      benchmark: null,
      observedAt: NOW,
    });
    const second = buildMarketFacts({
      holdings: [holding("AAPL", closes)],
      benchmark: null,
      observedAt: "2026-06-16T12:00:00.000Z",
    });
    expect(first[0].id).not.toBe(second[0].id);
  });

  it("every emitted fact is honestly labeled real (isSimulated: false) — this builder never receives a simulated-fallback series", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(150))],
      benchmark: { symbol: "SPX", closes: datedSeries(150, 4000) },
      observedAt: NOW,
    });
    expect(facts.every((f) => f.isSimulated === false)).toBe(true);
  });
});
