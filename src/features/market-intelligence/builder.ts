import { computeVolatilityStats } from "@/features/intelligence-engine/evaluators/shared";
import {
  computeBenchmarkRelativeReturn,
  computeCorrelation,
  computeMomentum,
  computePosition52W,
  computeTrailing52WeekRange,
} from "@/features/market-intelligence/metrics";
import { MOMENTUM_WINDOWS, type MarketFact } from "@/features/market-intelligence/types";
import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Phase 5B Market Fact Builder — the ONE place `MarketFact`s are computed.
 * Deterministic and provider-neutral: takes already-fetched
 * `AssetChartPoint[]` history (never fetches FMP itself), and returns a flat
 * `MarketFact[]` for `fact-builder.ts` to fold into `IntelligenceFacts`
 * additively. Never emits a fact it can't honestly support — every metric
 * function in `metrics.ts` returns `null` for insufficient data, and a
 * `null` here simply means no fact for that (symbol, factType, window)
 * triple, never a fabricated one.
 *
 * 52-week range is deliberately derived from the SAME historical-close
 * series already fetched for every holding (`computeTrailing52WeekRange()`)
 * rather than a separate per-holding profile fetch — `AssetDetailSummary.yearLow/
 * yearHigh` (FMP's intraday-based range, fetched only for the single symbol
 * a user is viewing on Asset Detail) would require N new FMP calls per
 * Fact Builder run, one per holding, directly violating this phase's "no new
 * provider calls" requirement. A close-price-derived range is a real,
 * honestly-labeled range from data already paid for, not a fabrication —
 * see `metrics.ts`'s own doc comment on `computeTrailing52WeekRange`.
 */

export type MarketFactHoldingInput = {
  symbol: string;
  currentPrice: number;
  historicalPrices: AssetChartPoint[];
  /**
   * Market Intelligence V2 Phase 2 — a single current-day volume reading,
   * when this holding was already selected for company enrichment (see
   * `CompanyFundamentals.volume`'s own doc comment for why this rides that
   * same, longer-lived cache rather than a dedicated fetch). `null`/`undefined`
   * for any holding outside that bounded set, or one FMP genuinely returned
   * no volume for — never fabricated, never backfilled from a different
   * holding. No historical volume series exists anywhere in this app (see
   * `buildVolumeFact()`'s own doc comment), so this can only ever produce a
   * single raw data point, never an expansion/breakout claim.
   */
  currentVolume?: number | null;
  /**
   * Market Intelligence V2 Phase 2 — an ADDITIONAL, same-asset-class
   * benchmark for this specific holding (e.g. XU100 for a BIST equity),
   * alongside (never instead of) the one broad-market `benchmark` below.
   * `null`/`undefined` when no honest same-asset-class benchmark exists for
   * this holding today (crypto/commodity/US equities all still only get the
   * broad-market comparison) — Phase 2 deliberately does not invent a
   * synthetic crypto index or force a semantically weak proxy.
   */
  assetClassBenchmark?: MarketFactBenchmarkInput | null;
};

export type MarketFactBenchmarkInput = {
  /** e.g. "SPX" — the app-facing symbol, matching `lib/market-data.ts`'s `MAJOR_INDICES` naming, never an FMP-specific symbol. */
  symbol: string;
  closes: AssetChartPoint[];
};

export type BuildMarketFactsInput = {
  holdings: MarketFactHoldingInput[];
  /** `null` when the benchmark's own historical fetch failed/returned nothing — benchmark-relative and benchmark-correlation facts are simply omitted, never computed against a fabricated series. */
  benchmark: MarketFactBenchmarkInput | null;
  /** One shared timestamp for every fact this run produces — mirrors `IntelligenceFacts.generatedAt`'s own "one clock per request" discipline. */
  observedAt: string;
};

/** Truncates to the calendar date only — two builder runs on the same day for the same (symbol, factType, window, benchmark) always produce the same fact id, the identity stability Unified Insight will eventually dedupe on (Phase 5A section 16). */
function observationDateKey(observedAt: string): string {
  return observedAt.slice(0, 10);
}

function buildFactId(
  factType: MarketFact["factType"],
  assetSymbol: string,
  window: MarketFact["window"],
  benchmarkSymbol: string | null,
  observedAt: string,
): string {
  return [
    "market",
    factType.toLowerCase(),
    assetSymbol,
    window ?? "na",
    benchmarkSymbol ?? "na",
    observationDateKey(observedAt),
  ].join(":");
}

function buildFact(
  factType: MarketFact["factType"],
  assetSymbol: string,
  value: number,
  options: {
    window?: MarketFact["window"];
    benchmarkSymbol?: string | null;
    observedAt: string;
  },
): MarketFact {
  const window = options.window ?? null;
  const benchmarkSymbol = options.benchmarkSymbol ?? null;
  return {
    id: buildFactId(factType, assetSymbol, window, benchmarkSymbol, options.observedAt),
    assetSymbol,
    factType,
    value,
    previousValue: null,
    window,
    benchmarkSymbol,
    observedAt: options.observedAt,
    // Every V1 fact type is computed purely from real historical closes —
    // this file's inputs never carry a simulated-fallback flag at all (see
    // this module's own doc comment), so every fact it emits is real.
    isSimulated: false,
  };
}

function buildMomentumFacts(holding: MarketFactHoldingInput, observedAt: string): MarketFact[] {
  const facts: MarketFact[] = [];
  for (const { window, tradingDays } of MOMENTUM_WINDOWS) {
    const value = computeMomentum(holding.historicalPrices, tradingDays);
    if (value !== null) {
      facts.push(buildFact("MOMENTUM", holding.symbol, value, { window, observedAt }));
    }
  }
  return facts;
}

function buildPosition52WFact(
  holding: MarketFactHoldingInput,
  observedAt: string,
): MarketFact | null {
  const range = computeTrailing52WeekRange(holding.historicalPrices);
  if (!range) return null;
  const value = computePosition52W(holding.currentPrice, range.low, range.high);
  if (value === null) return null;
  return buildFact("POSITION_52W", holding.symbol, value, { observedAt });
}

function buildVolatilityFacts(holding: MarketFactHoldingInput, observedAt: string): MarketFact[] {
  const stats = computeVolatilityStats(holding.historicalPrices);
  if (!stats) return [];
  return [
    buildFact("VOLATILITY", holding.symbol, stats.annualizedVolatilityPercent, { observedAt }),
    buildFact("VOLATILITY_PERCENTILE", holding.symbol, stats.historicalPercentile, { observedAt }),
  ];
}

function buildBenchmarkFacts(
  holding: MarketFactHoldingInput,
  benchmark: MarketFactBenchmarkInput,
  observedAt: string,
): MarketFact[] {
  const facts: MarketFact[] = [];

  for (const { window, tradingDays } of MOMENTUM_WINDOWS) {
    const relative = computeBenchmarkRelativeReturn(
      holding.historicalPrices,
      benchmark.closes,
      tradingDays,
    );
    if (relative !== null) {
      facts.push(
        buildFact("BENCHMARK_RELATIVE_RETURN", holding.symbol, relative.relativeReturn, {
          window,
          benchmarkSymbol: benchmark.symbol,
          observedAt,
        }),
      );
    }
  }

  // Asset-vs-benchmark correlation only — never full NxN holding-vs-holding
  // correlation in V1 (Phase 5B's own scope: "avoid full NxN work unless
  // needed," and no evaluator this phase touches consumes a holding-vs-
  // holding correlation). `computeCorrelation` itself is fully general and
  // tested for the holding-vs-holding case too; this builder simply chooses
  // not to invoke it that way yet.
  const correlation = computeCorrelation(holding.historicalPrices, benchmark.closes);
  if (correlation !== null) {
    facts.push(
      buildFact("CORRELATION", holding.symbol, correlation, {
        benchmarkSymbol: benchmark.symbol,
        observedAt,
      }),
    );
  }

  return facts;
}

/**
 * Market Intelligence V2 Phase 2 — a single current-day `VOLUME` fact.
 * Deliberately the narrowest honest claim this app's data can support: FMP's
 * `historical-price-eod/light` endpoint (the ONLY historical series this app
 * fetches, see `lib/market-data.ts`'s `getHistoricalPrices()`) returns
 * `{date, price}` only — no historical volume column exists anywhere in this
 * codebase to compute a "20-day average volume" baseline against. This
 * function therefore NEVER computes or claims an expansion/contraction
 * ratio ("1.8x normal volume") — it emits exactly one raw observed number,
 * full stop. A future phase with a real historical-volume data source can
 * safely add a second, distinct fact type for expansion without touching
 * this one. Returns `null` (no fact) for `undefined`/`null`/non-positive
 * volume — "no real value" stays missing, never a fabricated zero.
 */
function buildVolumeFact(holding: MarketFactHoldingInput, observedAt: string): MarketFact | null {
  const volume = holding.currentVolume;
  if (volume === null || volume === undefined || !(volume > 0)) return null;
  return buildFact("VOLUME", holding.symbol, volume, { observedAt });
}

/**
 * Builds every V1 `MarketFact` for a request's holdings, once. Cost is
 * strictly linear in `holdings.length` (already bounded upstream by
 * `fact-builder.ts`'s own `MAX_HOLDINGS_FOR_HISTORY`) — no I/O, no
 * per-evaluator recomputation, matching this phase's "fetch once, build
 * once, all evaluators share" rule.
 */
export function buildMarketFacts(input: BuildMarketFactsInput): MarketFact[] {
  const facts: MarketFact[] = [];

  for (const holding of input.holdings) {
    facts.push(...buildMomentumFacts(holding, input.observedAt));

    const position52W = buildPosition52WFact(holding, input.observedAt);
    if (position52W) facts.push(position52W);

    facts.push(...buildVolatilityFacts(holding, input.observedAt));

    const volumeFact = buildVolumeFact(holding, input.observedAt);
    if (volumeFact) facts.push(volumeFact);

    if (input.benchmark) {
      facts.push(...buildBenchmarkFacts(holding, input.benchmark, input.observedAt));
    }
    // Additive same-asset-class benchmark (e.g. XU100 for a BIST holding) —
    // never replaces the broad-market benchmark facts above.
    if (holding.assetClassBenchmark) {
      facts.push(...buildBenchmarkFacts(holding, holding.assetClassBenchmark, input.observedAt));
    }
  }

  return facts;
}
