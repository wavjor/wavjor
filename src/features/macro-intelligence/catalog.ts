import type { MacroFactType, MacroFrequency, MacroUnit } from "@/features/macro-intelligence/types";

/**
 * Phase 5E — the fixed, bounded V1 series catalog. Every FRED series id,
 * unit, and frequency here is a stable, publicly documented fact about that
 * series (not fetched at runtime) — this is the ONE place that knowledge
 * lives, so `fred-adapter.ts` never needs a second per-series metadata
 * request (worst case stays exactly one HTTP request per series, not two).
 */

export const FRED_SOURCE_FAMILY = "FRED (Federal Reserve Bank of St. Louis)";
export const MARKET_PROXY_SOURCE_FAMILY = "Wavjor Market Data (ETF proxy)";

export type FredLevelSeriesDefinition = {
  seriesId: string;
  factType: MacroFactType;
  unit: MacroUnit;
  frequency: MacroFrequency;
  /** Observations requested per fetch — a small, explicit buffer past the 2 actually needed (latest + previous release), covering weekend/holiday gaps in FRED's daily series. */
  historyDepth: number;
};

/** Direct pass-through series — `builder.ts` emits one `MacroFact` per entry from the latest + previous non-missing observation, no transformation beyond unit passthrough. */
export const FRED_LEVEL_SERIES: FredLevelSeriesDefinition[] = [
  {
    seriesId: "FEDFUNDS",
    factType: "FED_FUNDS_RATE",
    unit: "PERCENT",
    frequency: "MONTHLY",
    historyDepth: 3,
  },
  {
    seriesId: "UNRATE",
    factType: "UNEMPLOYMENT_RATE",
    unit: "PERCENT",
    frequency: "MONTHLY",
    historyDepth: 3,
  },
  {
    seriesId: "PAYEMS",
    factType: "NONFARM_PAYROLLS",
    unit: "THOUSANDS_OF_JOBS",
    frequency: "MONTHLY",
    historyDepth: 3,
  },
  {
    seriesId: "GDPC1",
    factType: "REAL_GDP",
    unit: "BILLIONS_OF_DOLLARS",
    frequency: "QUARTERLY",
    historyDepth: 3,
  },
  {
    seriesId: "DGS2",
    factType: "TREASURY_YIELD_2Y",
    unit: "PERCENT",
    frequency: "DAILY",
    historyDepth: 10,
  },
  {
    seriesId: "DGS10",
    factType: "TREASURY_YIELD_10Y",
    unit: "PERCENT",
    frequency: "DAILY",
    historyDepth: 10,
  },
];

export type FredYoySeriesDefinition = {
  seriesId: string;
  factType: MacroFactType;
  frequency: MacroFrequency;
  /** Deep enough to find both the latest YoY base point (12 months back) and the previous-month YoY base point (13 months back) even with a couple of missing/malformed observations in between. */
  historyDepth: number;
};

/** Raw FRED index-level series that only ever surface as a derived year-over-year percent fact — see `metrics.ts`'s `computeYoyChange`. */
export const FRED_YOY_INFLATION_SERIES: FredYoySeriesDefinition[] = [
  { seriesId: "CPIAUCSL", factType: "CPI_YOY", frequency: "MONTHLY", historyDepth: 16 },
  { seriesId: "CPILFESL", factType: "CORE_CPI_YOY", frequency: "MONTHLY", historyDepth: 16 },
  { seriesId: "PCEPI", factType: "PCE_YOY", frequency: "MONTHLY", historyDepth: 16 },
  { seriesId: "PCEPILFE", factType: "CORE_PCE_YOY", frequency: "MONTHLY", historyDepth: 16 },
];

/** Every FRED series id this feature ever requests — the fixed set `fact-builder.ts` fetches, at most one real HTTP request each per cache-cold run. */
export const ALL_FRED_SERIES_IDS: string[] = [
  ...FRED_LEVEL_SERIES.map((definition) => definition.seriesId),
  ...FRED_YOY_INFLATION_SERIES.map((definition) => definition.seriesId),
];

export type MarketProxySeriesDefinition = {
  /** The existing Wavjor-known symbol (`lib/market-data.ts`'s `ASSET_INDEX`/`CURATED_POPULAR`) this proxy reuses — never a new provider integration. */
  symbol: string;
  factType: MacroFactType;
};

/**
 * VIX and a broad-dollar-index (DXY) proxy are deliberately NOT included:
 * neither has an existing clean source anywhere in this app's market-data
 * infrastructure (no index quote, no ETF/FX proxy already wired up), and
 * this phase does not add a new paid provider to get one. Gold and Oil use
 * existing curated ETF proxies (`GLD`, `USO`) that `lib/market-data.ts`
 * already quotes today (real FMP quote with its own honest
 * `isSimulated`-flagged fallback) — no new provider, no new cost center.
 */
export const MARKET_PROXY_SERIES: MarketProxySeriesDefinition[] = [
  { symbol: "GLD", factType: "GOLD_PROXY" },
  { symbol: "USO", factType: "OIL_PROXY" },
];
