import type { AssetChartPoint } from "@/lib/market-data";
import type { MarketIntelligenceEngineInput } from "@/features/master-brain/market-intelligence/engine";
import type { SectorHistoryInput } from "@/features/master-brain/market-intelligence/sector-breadth";
import { SECTOR_BENCHMARK_CATALOG } from "@/features/sector-intelligence/catalog";

/**
 * Master Brain Phase 4 §4.22 — deterministic test fixtures. Test-only (mirrors
 * `shadow/mode.ts` neighbors' own `test-fixtures.ts` convention elsewhere in
 * this codebase — e.g. `research-engine/test-fixtures.ts`,
 * `intelligence-engine/brain/test-fixtures.ts` — never imported by
 * production code). No live network calls anywhere in this file — every
 * series is a hand-built, deterministic synthetic close-price sequence.
 */

const BASE_DATE = "2026-01-01";

function addDays(isoDate: string, days: number): string {
  const date = new Date(isoDate);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Builds a synthetic daily close-price series: `startPrice`, compounded by `dailyReturnPercent` for `days` trading days (one point per calendar day for simplicity — determinism only needs a stable count, not real trading-calendar accuracy). */
export function buildSeries(
  startPrice: number,
  dailyReturnPercent: number,
  days: number,
  startDate: string = BASE_DATE,
): AssetChartPoint[] {
  const points: AssetChartPoint[] = [];
  let price = startPrice;
  for (let i = 0; i < days; i += 1) {
    points.push({ date: addDays(startDate, i), price: Math.round(price * 100) / 100 });
    price = price * (1 + dailyReturnPercent / 100);
  }
  return points;
}

/** Two-segment series: a flat/base period, then a distinct trend for the tail — lets a fixture control short-term behavior independently of the long-term base. */
export function buildTwoSegmentSeries(
  startPrice: number,
  baseDailyReturnPercent: number,
  baseDays: number,
  tailDailyReturnPercent: number,
  tailDays: number,
  startDate: string = BASE_DATE,
): AssetChartPoint[] {
  const base = buildSeries(startPrice, baseDailyReturnPercent, baseDays, startDate);
  const tailStartPrice = base[base.length - 1].price;
  const tail = buildSeries(
    tailStartPrice,
    tailDailyReturnPercent,
    tailDays,
    addDays(startDate, baseDays),
  );
  return [...base, ...tail];
}

/** Every real catalog sector, each given the SAME `dailyReturnPercent` as the market benchmark — a neutral "everyone tracks the market" starting point for fixtures that only want to control a few sectors. */
export function uniformSectorHistories(
  dailyReturnPercent: number,
  days: number,
  startDate: string = BASE_DATE,
): SectorHistoryInput[] {
  const seen = new Set<string>();
  return SECTOR_BENCHMARK_CATALOG.filter((c) =>
    seen.has(c.benchmarkSymbol) ? false : (seen.add(c.benchmarkSymbol), true),
  ).map((c) => ({
    sector: c.sector,
    benchmarkSymbol: c.benchmarkSymbol,
    closes: buildSeries(100, dailyReturnPercent, days, startDate),
  }));
}

/** Overrides specific sectors' daily return within an otherwise-uniform set — the common shape every rotation/breadth fixture needs. */
export function sectorHistoriesWithOverrides(
  baseDailyReturnPercent: number,
  overrides: Record<string, number>,
  days: number,
  startDate: string = BASE_DATE,
): SectorHistoryInput[] {
  return uniformSectorHistories(baseDailyReturnPercent, days, startDate).map((entry) =>
    entry.sector in overrides
      ? { ...entry, closes: buildSeries(100, overrides[entry.sector], days, startDate) }
      : entry,
  );
}

const FIXTURE_DAYS = 200; // enough for the 180-trading-day long-term window plus headroom
const NOW = addDays(BASE_DATE, FIXTURE_DAYS - 1);

function baseInput(
  overrides: Partial<MarketIntelligenceEngineInput>,
): MarketIntelligenceEngineInput {
  return {
    now: NOW,
    indexSymbol: "SPX",
    indexCloses: buildSeries(4000, 0.05, FIXTURE_DAYS),
    sectorHistories: uniformSectorHistories(0.05, FIXTURE_DAYS),
    previous: null,
    ...overrides,
  };
}

/** Broad, healthy multi-timeframe uptrend: short/medium/long all agree, breadth broad. */
export const HEALTHY_BROAD_UPTREND_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildSeries(4000, 0.3, FIXTURE_DAYS),
  sectorHistories: uniformSectorHistories(0.32, FIXTURE_DAYS), // every sector modestly outperforms the index
});

/** Short-term rally inside a deteriorating long-term structure — trend alignment must stay distinguishable from a healthy uptrend, breadth narrow. */
export const NARROW_LATE_STAGE_RALLY_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildTwoSegmentSeries(4000, -0.15, FIXTURE_DAYS - 10, 0.6, 10),
  sectorHistories: sectorHistoriesWithOverrides(-0.15, { Technology: 0.7 }, FIXTURE_DAYS),
});

/** Early deterioration: long-term still up, medium/short already rolling over. */
export const EARLY_DETERIORATION_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildTwoSegmentSeries(4000, 0.1, FIXTURE_DAYS - 12, -0.3, 12),
  sectorHistories: sectorHistoriesWithOverrides(
    0.05,
    { Utilities: 0.3, "Consumer Defensive": 0.25 },
    FIXTURE_DAYS,
  ),
});

/** Clear risk-off: breadth deteriorating, defensive leadership, negative long-term trend. */
export const RISK_OFF_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildSeries(4000, -0.1, FIXTURE_DAYS),
  sectorHistories: sectorHistoriesWithOverrides(
    -0.15,
    { Utilities: 0.2, "Consumer Defensive": 0.2, Healthcare: 0.15 },
    FIXTURE_DAYS,
  ),
});

/** Volatility STRESS band via a sharp recent daily-return whipsaw. */
export const STRESS_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: [
    ...buildSeries(4000, 0.05, FIXTURE_DAYS - 20),
    ...Array.from({ length: 20 }, (_, i) => ({
      date: addDays(BASE_DATE, FIXTURE_DAYS - 20 + i),
      price: 4100 + (i % 2 === 0 ? 1 : -1) * 250, // alternating ±6% daily swings
    })),
  ],
});

export const VOLATILITY_COMPRESSION_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildTwoSegmentSeries(4000, 0.6, FIXTURE_DAYS - 20, 0.05, 20),
});

export const VOLATILITY_EXPANSION_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: [
    ...buildSeries(4000, 0.05, FIXTURE_DAYS - 20),
    ...Array.from({ length: 20 }, (_, i) => ({
      date: addDays(BASE_DATE, FIXTURE_DAYS - 20 + i),
      price: 4100 + (i % 2 === 0 ? 1 : -1) * 120,
    })),
  ],
});

/** Index trending up while sector participation narrows/deteriorates — the headline-vs-breadth divergence §4.4 requires be expressible. */
export const BREADTH_DIVERGENCE_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildSeries(4000, 0.15, FIXTURE_DAYS),
  sectorHistories: sectorHistoriesWithOverrides(-0.1, { Technology: 0.3 }, FIXTURE_DAYS), // only Technology keeps up; the rest lag
});

/** A clean rotation snapshot: cyclicals leading, defensives lagging — paired with a `previous` fixture (see `test-fixtures.test.ts`/engine tests) to exercise `rotated`. */
export const SECTOR_ROTATION_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  sectorHistories: sectorHistoriesWithOverrides(
    0.02,
    { Technology: 0.35, "Consumer Cyclical": 0.3, Utilities: -0.2, "Consumer Defensive": -0.2 },
    FIXTURE_DAYS,
  ),
});

/** Genuinely conflicting evidence: breadth says broad/healthy, volatility simultaneously elevated — the engine must preserve BOTH readings, never average them into a false middle. */
export const CONFLICTING_EVIDENCE_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: [
    ...buildSeries(4000, 0.15, FIXTURE_DAYS - 20),
    ...Array.from({ length: 20 }, (_, i) => ({
      date: addDays(BASE_DATE, FIXTURE_DAYS - 20 + i),
      price: 4300 + (i % 2 === 0 ? 1 : -1) * 130,
    })),
  ],
  sectorHistories: uniformSectorHistories(0.16, FIXTURE_DAYS), // broad participation, unlike a typical stress scenario
});

/** Stale/partial inputs: index history stops well before `now`, only a few sectors covered. */
export const STALE_PARTIAL_INPUT_FIXTURE: MarketIntelligenceEngineInput = {
  now: addDays(BASE_DATE, FIXTURE_DAYS + 10), // 10 days after the last real observation
  indexSymbol: "SPX",
  indexCloses: buildSeries(4000, 0.05, FIXTURE_DAYS),
  sectorHistories: uniformSectorHistories(0.05, FIXTURE_DAYS).slice(0, 3), // only 3 of 11 sectors covered
  previous: null,
};

/** Simulated/degraded provider data: empty index history — the honest "can't classify" case, never a guessed value. */
export const SIMULATED_DEGRADED_INPUT_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: [],
  sectorHistories: [],
});

/**
 * Counterfactual invalidation: classified RISK_OFF_DETERIORATION, but
 * breadth is already showing IMPROVING (an early disconfirming sign that
 * should be genuinely detected, not asserted away).
 */
export const COUNTERFACTUAL_INVALIDATION_FIXTURE: MarketIntelligenceEngineInput = baseInput({
  indexCloses: buildSeries(4000, -0.12, FIXTURE_DAYS),
  sectorHistories: sectorHistoriesWithOverrides(
    -0.15,
    { Utilities: 0.25, "Consumer Defensive": 0.2, Healthcare: 0.2 },
    FIXTURE_DAYS,
  ),
  previous: null,
});
