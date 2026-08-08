import {
  computeBenchmarkRelativeReturn,
  computeMomentum,
} from "@/features/market-intelligence/metrics";
import { MOMENTUM_WINDOWS, type MarketFactWindow } from "@/features/market-intelligence/types";
import { classifySectorMove } from "@/features/sector-intelligence/metrics";
import {
  resolveSectorBenchmark,
  SECTOR_SOURCE_FAMILY,
} from "@/features/sector-intelligence/catalog";
import type { SectorFact } from "@/features/sector-intelligence/types";
import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Phase 5F Sector Fact Builder — the ONE place `SectorFact`s are computed.
 * Pure and deterministic over already-fetched data (never calls FMP
 * itself), mirroring `market-intelligence/builder.ts` /
 * `company-intelligence/builder.ts` / `event-intelligence/builder.ts`'s
 * exact "fetch once → build once → all evaluators share" contract.
 *
 * NO PERSONALIZATION IN TRUTH: `sector`/`industry`/every numeric
 * value/`classification` this function emits is computed ONLY from real
 * price series and real `CompanyFact` sector/industry text — nothing here
 * ever reads a portfolio weight, a watchlist flag, or any other
 * user-specific input to decide a VALUE. The one place personalization
 * legitimately enters is `affectedAssets`, which is derived FROM
 * `input.holdings` purely as relevance bookkeeping — grouping symbols by
 * their already-computed real sector, never feeding back into how a
 * sector's own benchmark return/momentum/classification is computed. Two
 * different callers passing the same real sector/benchmark/market data
 * always get byte-identical `value`/`classification` fields regardless of
 * what holdings either of them passes in.
 *
 * NO CAUSALITY: `MOVE_CLASSIFICATION` states WHETHER an asset's move
 * tracked its sector/the market/neither — never WHY. Explaining why is
 * `FinancialEvent`(5D)/Research/5H Fusion's job, not this one's.
 */

function isoDateKey(observedAt: string): string {
  return observedAt.slice(0, 10);
}

function buildFactId(
  factType: SectorFact["factType"],
  sector: string,
  assetSymbol: string | null,
  window: MarketFactWindow | null,
  observedAt: string,
): string {
  return [
    "sector",
    factType.toLowerCase(),
    sector.toLowerCase().replace(/\s+/g, "-"),
    assetSymbol ?? "na",
    window ?? "na",
    isoDateKey(observedAt),
  ].join(":");
}

export type SectorHoldingInput = {
  symbol: string;
  /** A real `CompanyFact` `SECTOR` value — the caller (`fact-builder.ts`) is responsible for only ever passing holdings that actually have one this run. */
  sector: string;
  /** A real `CompanyFact` `INDUSTRY` value, or `null` when this run has none. */
  industry: string | null;
  /** The holding's own real historical closes — never simulated (see `types.ts`'s `provenance` doc comment). Empty/short history simply produces fewer/no facts for this holding, never a fabricated one. */
  historicalPrices: AssetChartPoint[];
};

export type SectorBenchmarkHistoryInput = {
  sector: string;
  benchmarkSymbol: string;
  /** The sector ETF's own real historical closes — `[]` when this run's fetch found nothing (unsupported plan, rate limit, unknown ticker); a sector with `[]` here simply produces no facts, never a fabricated benchmark return. */
  historicalPrices: AssetChartPoint[];
};

export type SectorMarketBenchmarkInput = {
  symbol: string;
  closes: AssetChartPoint[];
};

export type BuildSectorFactsInput = {
  /** Only holdings with a real sector this run (see `selectSectorHoldings()` below for how `fact-builder.ts` derives this from `CompanyFact`s). */
  holdings: SectorHoldingInput[];
  /** One entry per unique sector `fact-builder.ts` chose to fetch a benchmark for — already deduplicated, already bounded (see `MAX_SECTOR_BENCHMARKS_PER_REQUEST`). */
  sectorBenchmarks: SectorBenchmarkHistoryInput[];
  /** The SAME broad-market benchmark series `market-intelligence`'s own `MarketFact`s already use (Phase 5B's `MARKET_BENCHMARK_SYMBOL`/`benchmarkHistoricalPrices`) — reused, never refetched. `null` when this run's benchmark fetch found nothing; every `SECTOR_VS_MARKET_RETURN`/`MOVE_CLASSIFICATION` fact then simply doesn't get built (missing stays missing), while `SECTOR_BENCHMARK_RETURN`/`SECTOR_RELATIVE_RETURN` (which don't need the market leg) are unaffected. */
  marketBenchmark: SectorMarketBenchmarkInput | null;
  /** The batch's one shared clock (`IntelligenceFacts.generatedAt`). */
  observedAt: string;
};

function buildNumericFact(
  factType: Exclude<SectorFact["factType"], "MOVE_CLASSIFICATION">,
  params: {
    sector: string;
    industry: string | null;
    assetSymbol: string | null;
    affectedAssets: string[];
    window: MarketFactWindow;
    benchmarkSymbol: string | null;
    value: number;
    observedAt: string;
  },
): SectorFact {
  return {
    id: buildFactId(factType, params.sector, params.assetSymbol, params.window, params.observedAt),
    factType,
    sector: params.sector,
    industry: params.industry,
    assetSymbol: params.assetSymbol,
    affectedAssets: params.affectedAssets,
    window: params.window,
    benchmarkSymbol: params.benchmarkSymbol,
    previousValue: null,
    value: params.value,
    observedAt: params.observedAt,
    sourceFamily: SECTOR_SOURCE_FAMILY,
    provenance: "LIVE",
    isSimulated: false,
  };
}

/** Every distinct real portfolio symbol (from `holdings`) whose already-resolved sector matches `sector` — pure relevance derivation, sorted for determinism. */
function affectedAssetsForSector(holdings: SectorHoldingInput[], sector: string): string[] {
  return Array.from(
    new Set(
      holdings.filter((holding) => holding.sector === sector).map((holding) => holding.symbol),
    ),
  ).sort();
}

export function buildSectorFacts(input: BuildSectorFactsInput): SectorFact[] {
  const facts: SectorFact[] = [];

  // Sector-vs-market relative return, computed ONCE per (sector, window) —
  // shared by every holding in that sector below, never recomputed per
  // holding. Also cached here for `MOVE_CLASSIFICATION`'s own inputs.
  const sectorVsMarketBySectorAndWindow = new Map<string, { relativeReturn: number } | null>();

  for (const benchmark of input.sectorBenchmarks) {
    const affectedAssets = affectedAssetsForSector(input.holdings, benchmark.sector);

    for (const { window, tradingDays } of MOMENTUM_WINDOWS) {
      const momentum = computeMomentum(benchmark.historicalPrices, tradingDays);
      if (momentum !== null) {
        facts.push(
          buildNumericFact("SECTOR_BENCHMARK_RETURN", {
            sector: benchmark.sector,
            industry: null,
            assetSymbol: null,
            affectedAssets,
            window,
            benchmarkSymbol: benchmark.benchmarkSymbol,
            value: momentum,
            observedAt: input.observedAt,
          }),
        );
      }

      if (input.marketBenchmark) {
        const relative = computeBenchmarkRelativeReturn(
          benchmark.historicalPrices,
          input.marketBenchmark.closes,
          tradingDays,
        );
        sectorVsMarketBySectorAndWindow.set(`${benchmark.sector}:${window}`, relative);
        if (relative !== null) {
          facts.push(
            buildNumericFact("SECTOR_VS_MARKET_RETURN", {
              sector: benchmark.sector,
              industry: null,
              assetSymbol: null,
              affectedAssets,
              window,
              benchmarkSymbol: input.marketBenchmark.symbol,
              value: relative.relativeReturn,
              observedAt: input.observedAt,
            }),
          );
        }
      } else {
        sectorVsMarketBySectorAndWindow.set(`${benchmark.sector}:${window}`, null);
      }
    }
  }

  const benchmarkBySector = new Map(input.sectorBenchmarks.map((b) => [b.sector, b]));

  for (const holding of input.holdings) {
    const benchmark = benchmarkBySector.get(holding.sector);
    if (!benchmark) continue; // unsupported/unfetched sector — missing stays missing

    const affectedAssets = affectedAssetsForSector(input.holdings, holding.sector);

    for (const { window, tradingDays } of MOMENTUM_WINDOWS) {
      const assetVsSector = computeBenchmarkRelativeReturn(
        holding.historicalPrices,
        benchmark.historicalPrices,
        tradingDays,
      );
      if (assetVsSector !== null) {
        facts.push(
          buildNumericFact("SECTOR_RELATIVE_RETURN", {
            sector: holding.sector,
            industry: holding.industry,
            assetSymbol: holding.symbol,
            affectedAssets,
            window,
            benchmarkSymbol: benchmark.benchmarkSymbol,
            value: assetVsSector.relativeReturn,
            observedAt: input.observedAt,
          }),
        );
      }

      const sectorVsMarket = sectorVsMarketBySectorAndWindow.get(`${holding.sector}:${window}`);
      const { classification, reasons } = classifySectorMove({
        assetReturn: assetVsSector?.assetReturn ?? null,
        assetVsSectorRelative: assetVsSector?.relativeReturn ?? null,
        sectorVsMarketRelative: sectorVsMarket?.relativeReturn ?? null,
      });

      facts.push({
        id: buildFactId(
          "MOVE_CLASSIFICATION",
          holding.sector,
          holding.symbol,
          window,
          input.observedAt,
        ),
        factType: "MOVE_CLASSIFICATION",
        sector: holding.sector,
        industry: holding.industry,
        assetSymbol: holding.symbol,
        affectedAssets,
        window,
        benchmarkSymbol: benchmark.benchmarkSymbol,
        previousValue: null,
        value: classification,
        classificationReasons: reasons,
        observedAt: input.observedAt,
        sourceFamily: SECTOR_SOURCE_FAMILY,
        provenance: "LIVE",
        isSimulated: false,
      });
    }
  }

  return facts;
}

/**
 * Deterministic selection: dedupes by sector (a portfolio commonly holds
 * several symbols in the same real sector), keeping every symbol's own
 * `(symbol, industry, historicalPrices)` for `affectedAssets`/per-holding
 * facts, but only ONE unique sector name per entry — the value this
 * function returns IS the "which sectors are worth fetching a benchmark
 * for" list, capped at `MAX_SECTOR_BENCHMARKS_PER_REQUEST`. Never random,
 * never fetch order — sorted by sector name for full determinism. Exported
 * (pure, no I/O) so this bound is independently testable.
 */
export const MAX_SECTOR_BENCHMARKS_PER_REQUEST = 5;

export function selectSectorsForBenchmarking(
  holdingSectors: { symbol: string; sector: string }[],
): string[] {
  const uniqueSupportedSectors = Array.from(
    new Set(
      holdingSectors
        .map((holding) => holding.sector)
        .filter((sector) => resolveSectorBenchmark(sector) !== null),
    ),
  ).sort();
  return uniqueSupportedSectors.slice(0, MAX_SECTOR_BENCHMARKS_PER_REQUEST);
}
