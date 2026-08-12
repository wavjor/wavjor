import { describe, expect, it } from "vitest";
import {
  buildMarketFacts,
  type MarketFactHoldingInput,
} from "@/features/market-intelligence/builder";
import { MOMENTUM_HORIZON_LABEL } from "@/features/market-intelligence/types";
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
  extra: Partial<MarketFactHoldingInput> = {},
): MarketFactHoldingInput {
  return {
    symbol,
    currentPrice: currentPrice ?? historicalPrices[historicalPrices.length - 1]?.price ?? 100,
    historicalPrices,
    ...extra,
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

describe("buildMarketFacts — VOLUME (Market Intelligence V2 Phase 2)", () => {
  it("emits a single VOLUME fact when a real current-day volume is provided (test #11 — availability)", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(30), undefined, { currentVolume: 52_000_000 })],
      benchmark: null,
      observedAt: NOW,
    });
    const volume = facts.filter((f) => f.factType === "VOLUME");
    expect(volume).toHaveLength(1);
    expect(volume[0].value).toBe(52_000_000);
    expect(volume[0].window).toBeNull();
  });

  it("never claims an expansion/baseline ratio — the fact is a single raw number, nothing else (test #12)", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(30), undefined, { currentVolume: 9_000_000 })],
      benchmark: null,
      observedAt: NOW,
    });
    const volume = facts.find((f) => f.factType === "VOLUME")!;
    // The fact's own value is exactly the raw observed number — no derived
    // multiplier/ratio field exists anywhere on MarketFact for VOLUME.
    expect(volume.value).toBe(9_000_000);
    expect(volume.previousValue).toBeNull();
  });

  it("emits no VOLUME fact when no current-day volume was fetched — missing stays missing, never a fabricated fact (test #13 — unsupported/unavailable)", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(30))], // currentVolume omitted
      benchmark: null,
      observedAt: NOW,
    });
    expect(facts.filter((f) => f.factType === "VOLUME")).toEqual([]);
  });

  it("emits no VOLUME fact for a null or non-positive volume reading — never a fabricated zero", () => {
    const nullVolume = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(30), undefined, { currentVolume: null })],
      benchmark: null,
      observedAt: NOW,
    });
    const zeroVolume = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(30), undefined, { currentVolume: 0 })],
      benchmark: null,
      observedAt: NOW,
    });
    expect(nullVolume.filter((f) => f.factType === "VOLUME")).toEqual([]);
    expect(zeroVolume.filter((f) => f.factType === "VOLUME")).toEqual([]);
  });

  it("a VOLUME fact is always honestly labeled real, never simulated (test #14 — simulated never promoted to live)", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(30), undefined, { currentVolume: 1_000_000 })],
      benchmark: null,
      observedAt: NOW,
    });
    expect(facts.find((f) => f.factType === "VOLUME")!.isSimulated).toBe(false);
  });
});

describe("buildMarketFacts — asset-class benchmark (Market Intelligence V2 Phase 2 relative strength)", () => {
  it("computes BENCHMARK_RELATIVE_RETURN against BOTH the broad-market benchmark and a holding's own asset-class benchmark, additively", () => {
    const facts = buildMarketFacts({
      holdings: [
        holding("THYAO", datedSeries(150), undefined, {
          assetClassBenchmark: { symbol: "XU100", closes: datedSeries(150, 9000) },
        }),
      ],
      benchmark: { symbol: "SPX", closes: datedSeries(150, 4000) },
      observedAt: NOW,
    });
    const relative = facts.filter((f) => f.factType === "BENCHMARK_RELATIVE_RETURN");
    const benchmarkSymbols = new Set(relative.map((f) => f.benchmarkSymbol));
    expect(benchmarkSymbols).toEqual(new Set(["SPX", "XU100"]));
  });

  it("a holding with no asset-class benchmark only ever gets the broad-market comparison — never a fabricated second benchmark", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(150))],
      benchmark: { symbol: "SPX", closes: datedSeries(150, 4000) },
      observedAt: NOW,
    });
    const relative = facts.filter((f) => f.factType === "BENCHMARK_RELATIVE_RETURN");
    expect(new Set(relative.map((f) => f.benchmarkSymbol))).toEqual(new Set(["SPX"]));
  });
});

describe("MOMENTUM_HORIZON_LABEL — honest horizon mapping", () => {
  it("maps every window to a label supported by real daily-close data, with no SHORT_TERM/INTRADAY entry", () => {
    expect(MOMENTUM_HORIZON_LABEL["5D"]).toBe("SWING");
    expect(MOMENTUM_HORIZON_LABEL["20D"]).toBe("SWING");
    expect(MOMENTUM_HORIZON_LABEL["60D"]).toBe("MEDIUM_TERM");
    expect(MOMENTUM_HORIZON_LABEL["120D"]).toBe("LONG_TERM");
    expect(Object.values(MOMENTUM_HORIZON_LABEL)).not.toContain("SHORT_TERM");
    expect(Object.values(MOMENTUM_HORIZON_LABEL)).not.toContain("INTRADAY");
  });

  it("multi-horizon momentum values are preserved per-window, never averaged into one number (test #4 — disagreement preserved)", () => {
    // A series that rises early then reverses hard near the end, so the
    // short (5D) and long (120D) momentum windows genuinely disagree in
    // sign — a real, deterministic case for "don't average away disagreement."
    const points: AssetChartPoint[] = [];
    let price = 100;
    const start = new Date("2024-01-01T00:00:00.000Z");
    for (let i = 0; i < 130; i += 1) {
      price = i < 120 ? price * 1.01 : price * 0.9;
      const date = new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10);
      points.push({ date, price });
    }
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", points)],
      benchmark: null,
      observedAt: NOW,
    });
    const momentum = facts.filter((f) => f.factType === "MOMENTUM");
    const bySign = new Map(momentum.map((f) => [f.window, Math.sign(f.value)]));
    // 5D captures only the late reversal (negative); 120D still nets
    // positive from the long earlier climb — genuinely different signs,
    // and both are present as separate facts rather than one blended value.
    expect(bySign.get("5D")).toBe(-1);
    expect(bySign.get("120D")).toBe(1);
    expect(momentum).toHaveLength(4);
  });

  it("insufficient history yields no momentum fact for that window rather than a weak/fabricated one (test #5)", () => {
    const facts = buildMarketFacts({
      holdings: [holding("AAPL", datedSeries(10))], // enough for 5D only
      benchmark: null,
      observedAt: NOW,
    });
    const windows = facts.filter((f) => f.factType === "MOMENTUM").map((f) => f.window);
    expect(windows).toEqual(["5D"]);
  });
});
