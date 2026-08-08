import "server-only";
import {
  computePortfolioMetrics,
  computeStressScenarios,
  convertHoldingValueToUsd,
  type PortfolioMetrics,
  type StressScenario,
} from "@/lib/portfolio-metrics";
import {
  getCachedCompanyFundamentals,
  getHistoricalPricesForIndex,
  getHistoricalPricesForSymbol,
  getMarketIndices,
  isUsMarketSessionOpen,
  type AssetChartPoint,
  type CompanyFundamentals,
  type MarketQuote,
} from "@/lib/market-data";
import { buildEnvironmentSignals, type EnvironmentSignal } from "@/lib/environment-signals";
import {
  getPortfolioIntelligence,
  getWatchlistIntelligence,
} from "@/features/personal-intelligence/service";
import { buildMarketFacts } from "@/features/market-intelligence/builder";
import type { MarketFact } from "@/features/market-intelligence/types";
import { buildCompanyFacts } from "@/features/company-intelligence/builder";
import type { CompanyFact } from "@/features/company-intelligence/types";
import type { PortfolioAssetType, PortfolioHolding } from "@/lib/mock-portfolio-data";
import type {
  PersonalSummaryInput,
  PortfolioIntelligence,
  WatchlistIntelligence,
} from "@/features/personal-intelligence/types";

/**
 * The Fact Builder (section 5). Builds `IntelligenceFacts` **once** per
 * request, reusing every existing production calculation named in section 3
 * — `computePortfolioMetrics`, `computeStressScenarios`,
 * `convertHoldingValueToUsd`, `getPortfolioIntelligence`,
 * `getWatchlistIntelligence`, `getMarketIndices`, `isUsMarketSessionOpen`,
 * plus `buildEnvironmentSignals` (added last session, already shared between
 * the Dashboard's "What Changed" strip and its Intelligence surface) — none
 * of it is recomputed. All 12 evaluators in `evaluators/` consume this same
 * object; nothing downstream re-fetches FMP/Supabase (section 32).
 */

/** Minimal, real fields an `alert_rules` row needs for novelty/eligibility — caller-supplied (not fetched here) so this module stays a pure function of its input, testable with plain fixtures, and never touches Supabase directly (only `service.ts`, which already resolves a session, fetches these rows). */
export type AlertRuleFact = {
  id: string;
  category: "price" | "portfolio-risk";
  targetLabel: string;
  symbol: string | null;
  enabled: boolean;
  triggeredToday: boolean;
  conditionMet: boolean;
};

export type IntelligenceFactsInput = PersonalSummaryInput & {
  activeAlertRules?: AlertRuleFact[];
};

/**
 * A single holding enriched beyond what `PortfolioMover` carries (that type
 * is capped to the top 3 contributors/detractors — see `MAX_MOVERS` in
 * `personal-intelligence/service.ts`). `weightPercent` here covers *every*
 * holding, computed via the exported `convertHoldingValueToUsd()` against
 * `metrics.totalBalance` — the same numerator/denominator `buildMover()`
 * uses internally, just not capped to a top-N subset. `historicalPrices` is
 * real daily closes from `getHistoricalPricesForSymbol()` (empty array, not
 * fabricated, when FMP has no data for that symbol on this plan).
 */
export type HoldingFact = {
  symbol: string;
  name: string;
  currency: "USD" | "TRY";
  weightPercent: number;
  currentPrice: number;
  /** All-time (since purchase) — this app has no real intraday/daily-change data for a holding (see the prior DATA AUDIT, section D). Never relabel this "today's change". */
  totalReturnPercent: number;
  totalReturn: number;
  historicalPrices: AssetChartPoint[];
};

export type IntelligenceFacts = {
  hasPortfolio: boolean;
  hasWatchlist: boolean;
  metrics: PortfolioMetrics;
  portfolioIntelligence: PortfolioIntelligence;
  holdings: HoldingFact[];
  watchlistIntelligence: WatchlistIntelligence;
  watchlistSymbols: string[];
  stressScenarios: StressScenario[];
  marketIndices: MarketQuote[];
  environmentSignals: EnvironmentSignal[];
  marketSessionOpen: boolean;
  activeAlertRules: AlertRuleFact[];
  /**
   * Phase 5B — deterministic momentum/52-week-position/volatility/
   * benchmark-relative-return/correlation facts, one flat list shared by
   * every evaluator (`features/market-intelligence/builder.ts`'s
   * `buildMarketFacts()`), computed once here from the SAME
   * `historicalPrices`/`marketIndices` this function already fetches for
   * `holdings`/`environmentSignals` above — never a second per-evaluator
   * fetch. Empty for a symbol/window/metric this run couldn't honestly
   * support (insufficient history, no benchmark data) — never a fabricated
   * fact.
   */
  marketFacts: MarketFact[];
  /**
   * Phase 5C — real sector/industry/market-cap/income/margin/cash-flow/
   * valuation/growth facts (`features/company-intelligence/builder.ts`'s
   * `buildCompanyFacts()`), for only a small, weight-prioritized subset of
   * `holdings` (see `MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT` below) — company
   * fundamentals cost several FMP requests per symbol, unlike a single
   * quote/history call, so this is deliberately NOT fetched for every
   * holding the way `historicalPrices`/`marketFacts` are. Empty for any
   * holding this run didn't select, couldn't honestly support (crypto/ETF/
   * commodity, or a real fetch failure), or simply didn't enrich this
   * request — never a fabricated fact.
   */
  companyFacts: CompanyFact[];
  generatedAt: string;
};

/** Defensive cap on per-holding historical-price fetches — bounds worst-case FMP calls for a user with an unusually large number of positions; each call is still the app's existing 600s-cached endpoint (`FMP_REVALIDATE_SECONDS`), not a new cost center. */
const MAX_HOLDINGS_FOR_HISTORY = 15;

/** Phase 5B's one broad-market benchmark — "SPX" (S&P 500) already exists in `lib/market-data.ts`'s `MAJOR_INDICES` and `marketIndices` above; this is the same instrument, just also fetched as a real historical-close series via `getHistoricalPricesForIndex()` for benchmark-relative-return/correlation math. */
const MARKET_BENCHMARK_SYMBOL = "SPX";

/**
 * Phase 5C — a SMALLER, explicit cap than `MAX_HOLDINGS_FOR_HISTORY`
 * (15), deliberately: `getCachedCompanyFundamentals()` costs up to 5 real
 * FMP requests per symbol on a cache miss (1 for `getAssetCore`'s profile
 * call — 2 if profile fails and it falls back to quote; 2 for
 * `getAssetRatios`'s `ratios-ttm` + `financial-growth`, in parallel; 2 for
 * `getAssetFinancials`'s `income-statement` + `cash-flow-statement`, in
 * parallel — see `getAssetCore`/`getAssetRatios`/`getAssetFinancials`'s own
 * doc comments), roughly 5x a single historical-price call. Bounding this
 * separately keeps worst-case company-enrichment cost to
 * `MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT * 5` = 25 real FMP requests per
 * cache-cold request, regardless of how many holdings a user actually has
 * — and `getCachedCompanyFundamentals()`'s own 6-hour cache means this
 * worst case is paid at most once per symbol per 6 hours, not per request.
 */
export const MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT = 5;

/** Crypto/commodity/cash never have real sector/income-statement/ratio data — excluded before any fetch happens (see `getCachedCompanyFundamentals()`'s own, second, zero-cost category check for the finer-grained ETF exclusion this coarser DB-level `assetType` can't express). */
export const COMPANY_ENRICHMENT_EXCLUDED_ASSET_TYPES: ReadonlySet<PortfolioAssetType> = new Set([
  "crypto",
  "commodity",
  "cash",
]);

/**
 * Deterministic selection: dedupes by symbol (keeping the larger position
 * if a symbol somehow appears more than once), excludes asset types that
 * never have real company fundamentals, then prioritizes by real portfolio
 * weight — the same "most relevant holdings first" principle
 * `single-position-risk.ts`/`concentration.ts` already rank by. Never
 * random, never fetch order. Exported (pure, no I/O) so this selection
 * logic can be unit tested directly without `buildIntelligenceFacts()`'s
 * own real Supabase/FMP I/O.
 */
export function selectHoldingsForCompanyEnrichment(
  holdings: PortfolioHolding[],
  weightPercentBySymbol: Map<string, number>,
): string[] {
  const bestBySymbol = new Map<string, PortfolioHolding>();
  for (const holding of holdings) {
    if (COMPANY_ENRICHMENT_EXCLUDED_ASSET_TYPES.has(holding.assetType)) continue;
    const existing = bestBySymbol.get(holding.symbol);
    if (!existing || holding.totalValue > existing.totalValue) {
      bestBySymbol.set(holding.symbol, holding);
    }
  }

  return Array.from(bestBySymbol.keys())
    .sort((a, b) => (weightPercentBySymbol.get(b) ?? 0) - (weightPercentBySymbol.get(a) ?? 0))
    .slice(0, MAX_HOLDINGS_FOR_COMPANY_ENRICHMENT);
}

export async function buildIntelligenceFacts(
  input: IntelligenceFactsInput,
): Promise<IntelligenceFacts> {
  const {
    holdings,
    cashBalance,
    exchangeRates = {},
    watchlistSymbols,
    activeAlertRules = [],
  } = input;

  const metrics = computePortfolioMetrics(holdings, cashBalance, exchangeRates);
  const portfolioIntelligence = getPortfolioIntelligence({ holdings, cashBalance, exchangeRates });
  const stressScenarios = computeStressScenarios(holdings, metrics.totalBalance);

  // Real USD-normalized weight per symbol, computed once here (same
  // `convertHoldingValueToUsd`/`metrics.totalBalance` math `holdingFacts`
  // below also uses) so company-enrichment SELECTION can happen before the
  // fetch stage below, letting its fetches run in the SAME Promise.all as
  // every other real I/O this function does — no extra request round trip.
  const weightPercentBySymbol = new Map(
    holdings.map((holding) => {
      const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
      const weightPercent = metrics.totalBalance > 0 ? (usdValue / metrics.totalBalance) * 100 : 0;
      return [holding.symbol, weightPercent] as const;
    }),
  );
  const companyEnrichmentSymbols = selectHoldingsForCompanyEnrichment(
    holdings,
    weightPercentBySymbol,
  );

  const holdingsForHistory = holdings.slice(0, MAX_HOLDINGS_FOR_HISTORY);
  const [
    watchlistIntelligence,
    marketIndices,
    historicalBySymbol,
    benchmarkHistoricalPrices,
    companyFundamentalsResults,
  ] = await Promise.all([
    getWatchlistIntelligence({ symbols: watchlistSymbols }),
    getMarketIndices(),
    Promise.all(holdingsForHistory.map((holding) => getHistoricalPricesForSymbol(holding.symbol))),
    getHistoricalPricesForIndex(MARKET_BENCHMARK_SYMBOL),
    Promise.all(companyEnrichmentSymbols.map((symbol) => getCachedCompanyFundamentals(symbol))),
  ]);

  const historicalBySymbolMap = new Map(
    holdingsForHistory.map((holding, index) => [holding.symbol, historicalBySymbol[index]]),
  );

  const companyFundamentalsBySymbol = new Map<string, CompanyFundamentals>();
  companyEnrichmentSymbols.forEach((symbol, index) => {
    const fundamentals = companyFundamentalsResults[index];
    if (fundamentals) companyFundamentalsBySymbol.set(symbol, fundamentals);
  });

  const holdingFacts: HoldingFact[] = holdings.map((holding) => ({
    symbol: holding.symbol,
    name: holding.name,
    currency: holding.currency,
    weightPercent: weightPercentBySymbol.get(holding.symbol) ?? 0,
    currentPrice: holding.currentPrice,
    totalReturnPercent: holding.totalReturnPercent,
    totalReturn: holding.totalReturn,
    historicalPrices: historicalBySymbolMap.get(holding.symbol) ?? [],
  }));

  const generatedAt = new Date().toISOString();

  // Phase 5B — built once, from the exact `historicalPrices`/benchmark
  // series just fetched above, never a second fetch per evaluator. Only
  // real holdings within `MAX_HOLDINGS_FOR_HISTORY` carry real
  // `historicalPrices` at all (see `holdingFacts` above), so this stays
  // linear in the same already-bounded set — no new cost center.
  const marketFacts = buildMarketFacts({
    holdings: holdingFacts.map((holding) => ({
      symbol: holding.symbol,
      currentPrice: holding.currentPrice,
      historicalPrices: holding.historicalPrices,
    })),
    benchmark:
      benchmarkHistoricalPrices.length > 0
        ? { symbol: MARKET_BENCHMARK_SYMBOL, closes: benchmarkHistoricalPrices }
        : null,
    observedAt: generatedAt,
  });

  // Phase 5C — built once, from the already-fetched (and already-bounded)
  // `companyFundamentalsBySymbol` above, never a second fetch per
  // evaluator.
  const companyFacts = buildCompanyFacts({
    holdings: Array.from(companyFundamentalsBySymbol.entries()).map(([symbol, fundamentals]) => ({
      symbol,
      fundamentals,
    })),
    observedAt: generatedAt,
  });

  return {
    hasPortfolio: holdings.length > 0,
    hasWatchlist: watchlistSymbols.length > 0,
    metrics,
    portfolioIntelligence,
    holdings: holdingFacts,
    watchlistIntelligence,
    watchlistSymbols,
    stressScenarios,
    marketIndices,
    environmentSignals: buildEnvironmentSignals(marketIndices),
    marketSessionOpen: isUsMarketSessionOpen(),
    activeAlertRules,
    marketFacts,
    companyFacts,
    generatedAt,
  };
}
