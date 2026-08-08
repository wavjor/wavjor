/**
 * Phase 5F — the explicit, bounded sector → benchmark ETF catalog. Every
 * mapping below is a real, well-known, liquid US-listed SPDR Select Sector
 * ETF (the standard industry benchmark for each GICS-like sector) — the
 * same real-world fact FMP's own `sector` classification is built around,
 * not something invented for this phase. Each ETF is a plain equity ticker
 * fetched through the EXACT same `getHistoricalPricesForSymbol()`/
 * `getQuotes()` path this app already uses for every other symbol
 * (identical mechanism to `GLD`/`USO` in Phase 5E's `MARKET_PROXY_SERIES`)
 * — no new provider, no new endpoint, no commercial decision.
 *
 * Live-fetch success for these SPECIFIC tickers has not been individually
 * confirmed against this project's actual FMP key in this session (unlike
 * `market-data.ts`'s "CONFIRMED LIVE" claims for indices/`GLD`) — they are
 * expected to behave the same as any other plain equity/ETF ticker
 * (confirmed to work for `GLD`). If a specific sector ETF 402s or has no
 * data on this plan, that sector's facts simply degrade to missing — the
 * same graceful per-symbol fallback every other part of this app already
 * has, never a fabricated benchmark return.
 *
 * Real FMP `sector` strings vary slightly by API version/plan for the
 * financial-sector label specifically (`"Financial Services"` vs
 * `"Financials"` have both been observed in this app's own fixtures/prior
 * phases — see `company-intelligence/builder.test.ts`) — both keys are
 * listed explicitly below, mapped to the SAME real fund (`XLF`); this is
 * not a fuzzy/invented alias, both strings genuinely name the same
 * real-world sector. Every other sector has exactly one key. No fuzzy
 * matching, no partial/substring matching anywhere in this catalog — an
 * unrecognized `sector` string simply has no benchmark (see
 * `resolveSectorBenchmark` in `builder.ts`).
 */

export const SECTOR_SOURCE_FAMILY = "Sector ETF (SPDR Select Sector)";

export type SectorBenchmarkDefinition = {
  /** The real `CompanyFact` `SECTOR` string this benchmark applies to. */
  sector: string;
  /** The SPDR Select Sector ETF ticker — an ordinary, already-supported equity/ETF symbol. */
  benchmarkSymbol: string;
  /** The fund's real name, for diagnostics/inspectability only — never surfaced as if it were a `CompanyFact`. */
  benchmarkName: string;
};

export const SECTOR_BENCHMARK_CATALOG: readonly SectorBenchmarkDefinition[] = [
  {
    sector: "Technology",
    benchmarkSymbol: "XLK",
    benchmarkName: "Technology Select Sector SPDR Fund",
  },
  {
    sector: "Healthcare",
    benchmarkSymbol: "XLV",
    benchmarkName: "Health Care Select Sector SPDR Fund",
  },
  {
    sector: "Financial Services",
    benchmarkSymbol: "XLF",
    benchmarkName: "Financial Select Sector SPDR Fund",
  },
  {
    sector: "Financials",
    benchmarkSymbol: "XLF",
    benchmarkName: "Financial Select Sector SPDR Fund",
  },
  {
    sector: "Consumer Cyclical",
    benchmarkSymbol: "XLY",
    benchmarkName: "Consumer Discretionary Select Sector SPDR Fund",
  },
  {
    sector: "Consumer Defensive",
    benchmarkSymbol: "XLP",
    benchmarkName: "Consumer Staples Select Sector SPDR Fund",
  },
  { sector: "Energy", benchmarkSymbol: "XLE", benchmarkName: "Energy Select Sector SPDR Fund" },
  {
    sector: "Industrials",
    benchmarkSymbol: "XLI",
    benchmarkName: "Industrial Select Sector SPDR Fund",
  },
  {
    sector: "Basic Materials",
    benchmarkSymbol: "XLB",
    benchmarkName: "Materials Select Sector SPDR Fund",
  },
  {
    sector: "Real Estate",
    benchmarkSymbol: "XLRE",
    benchmarkName: "Real Estate Select Sector SPDR Fund",
  },
  {
    sector: "Utilities",
    benchmarkSymbol: "XLU",
    benchmarkName: "Utilities Select Sector SPDR Fund",
  },
  {
    sector: "Communication Services",
    benchmarkSymbol: "XLC",
    benchmarkName: "Communication Services Select Sector SPDR Fund",
  },
];

/** Every distinct benchmark ETF ticker the catalog ever names — 11 unique symbols across the 12 sector keys (`Financials`/`Financial Services` share `XLF`). */
export const ALL_SECTOR_BENCHMARK_SYMBOLS: string[] = Array.from(
  new Set(SECTOR_BENCHMARK_CATALOG.map((definition) => definition.benchmarkSymbol)),
);

const CATALOG_BY_SECTOR = new Map(
  SECTOR_BENCHMARK_CATALOG.map((definition) => [definition.sector, definition]),
);

/** Exact, case-sensitive match only — no fuzzy/substring matching. An unrecognized sector string returns `null`, never a guessed nearest match. */
export function resolveSectorBenchmark(sector: string): SectorBenchmarkDefinition | null {
  return CATALOG_BY_SECTOR.get(sector) ?? null;
}
