import "server-only";
import {
  computePortfolioMetrics,
  computeStressScenarios,
  convertHoldingValueToUsd,
  type PortfolioMetrics,
  type StressScenario,
} from "@/lib/portfolio-metrics";
import {
  getHistoricalPricesForIndex,
  getHistoricalPricesForSymbol,
  getMarketIndices,
  isUsMarketSessionOpen,
  type AssetChartPoint,
  type MarketQuote,
} from "@/lib/market-data";
import { buildEnvironmentSignals, type EnvironmentSignal } from "@/lib/environment-signals";
import {
  getPortfolioIntelligence,
  getWatchlistIntelligence,
} from "@/features/personal-intelligence/service";
import { buildMarketFacts } from "@/features/market-intelligence/builder";
import type { MarketFact } from "@/features/market-intelligence/types";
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
  generatedAt: string;
};

/** Defensive cap on per-holding historical-price fetches — bounds worst-case FMP calls for a user with an unusually large number of positions; each call is still the app's existing 600s-cached endpoint (`FMP_REVALIDATE_SECONDS`), not a new cost center. */
const MAX_HOLDINGS_FOR_HISTORY = 15;

/** Phase 5B's one broad-market benchmark — "SPX" (S&P 500) already exists in `lib/market-data.ts`'s `MAJOR_INDICES` and `marketIndices` above; this is the same instrument, just also fetched as a real historical-close series via `getHistoricalPricesForIndex()` for benchmark-relative-return/correlation math. */
const MARKET_BENCHMARK_SYMBOL = "SPX";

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

  const holdingsForHistory = holdings.slice(0, MAX_HOLDINGS_FOR_HISTORY);
  const [watchlistIntelligence, marketIndices, historicalBySymbol, benchmarkHistoricalPrices] =
    await Promise.all([
      getWatchlistIntelligence({ symbols: watchlistSymbols }),
      getMarketIndices(),
      Promise.all(
        holdingsForHistory.map((holding) => getHistoricalPricesForSymbol(holding.symbol)),
      ),
      getHistoricalPricesForIndex(MARKET_BENCHMARK_SYMBOL),
    ]);

  const historicalBySymbolMap = new Map(
    holdingsForHistory.map((holding, index) => [holding.symbol, historicalBySymbol[index]]),
  );

  const holdingFacts: HoldingFact[] = holdings.map((holding) => {
    const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
    return {
      symbol: holding.symbol,
      name: holding.name,
      currency: holding.currency,
      weightPercent: metrics.totalBalance > 0 ? (usdValue / metrics.totalBalance) * 100 : 0,
      currentPrice: holding.currentPrice,
      totalReturnPercent: holding.totalReturnPercent,
      totalReturn: holding.totalReturn,
      historicalPrices: historicalBySymbolMap.get(holding.symbol) ?? [],
    };
  });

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
    generatedAt,
  };
}
