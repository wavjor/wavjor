import "server-only";
import {
  computePortfolioMetrics,
  computeStressScenarios,
  convertHoldingValueToUsd,
  type PortfolioMetrics,
  type StressScenario,
} from "@/lib/portfolio-metrics";
import {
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
  generatedAt: string;
};

/** Defensive cap on per-holding historical-price fetches — bounds worst-case FMP calls for a user with an unusually large number of positions; each call is still the app's existing 600s-cached endpoint (`FMP_REVALIDATE_SECONDS`), not a new cost center. */
const MAX_HOLDINGS_FOR_HISTORY = 15;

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
  const [watchlistIntelligence, marketIndices, historicalBySymbol] = await Promise.all([
    getWatchlistIntelligence({ symbols: watchlistSymbols }),
    getMarketIndices(),
    Promise.all(holdingsForHistory.map((holding) => getHistoricalPricesForSymbol(holding.symbol))),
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
    generatedAt: new Date().toISOString(),
  };
}
