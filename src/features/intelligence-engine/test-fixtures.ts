import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import { computePortfolioMetrics, computeStressScenarios } from "@/lib/portfolio-metrics";
import { getPortfolioIntelligence } from "@/features/personal-intelligence/service";
import type { HoldingFact, IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { WatchlistIntelligence } from "@/features/personal-intelligence/types";
import type { AssetChartPoint, MarketQuote } from "@/lib/market-data";

/**
 * Test-only fixture builders — never imported by production code. They let
 * every evaluator be unit tested as a pure function over a hand-built
 * `IntelligenceFacts` object, with zero network/Supabase calls (unlike
 * `buildIntelligenceFacts()` itself, which is `server-only` and does real
 * I/O).
 */

export function buildFixtureHolding(overrides: Partial<PortfolioHolding> = {}): PortfolioHolding {
  return buildHolding({
    symbol: overrides.symbol ?? "AAPL",
    name: overrides.name ?? "Apple Inc.",
    shares: overrides.shares ?? 10,
    avgPrice: overrides.avgPrice ?? 150,
    currentPrice: overrides.currentPrice ?? 180,
    currency: overrides.currency ?? "USD",
    assetType: overrides.assetType ?? "equity",
  });
}

export const EMPTY_WATCHLIST_INTELLIGENCE: WatchlistIntelligence = {
  positiveMovers: [],
  negativeMovers: [],
  recentChanges: [],
  generatedAt: new Date().toISOString(),
};

const BASE_FACTS: IntelligenceFacts = {
  hasPortfolio: false,
  hasWatchlist: false,
  metrics: computePortfolioMetrics([], 0, {}),
  portfolioIntelligence: getPortfolioIntelligence({ holdings: [], cashBalance: 0 }),
  holdings: [],
  watchlistIntelligence: EMPTY_WATCHLIST_INTELLIGENCE,
  watchlistSymbols: [],
  stressScenarios: [],
  marketIndices: [] as MarketQuote[],
  environmentSignals: [],
  marketSessionOpen: true,
  activeAlertRules: [],
  marketFacts: [],
  companyFacts: [],
  financialEvents: [],
  macroFacts: [],
  sectorFacts: [],
  relationshipGraph: {
    nodes: [],
    edges: [],
    observedAt: new Date().toISOString(),
    truncated: false,
  },
  generatedAt: new Date().toISOString(),
};

/** A bare, empty-portfolio baseline — spread-override any field directly for evaluator-specific control (e.g. `holdings`, `watchlistIntelligence`, `environmentSignals`). */
export function buildMinimalFacts(overrides: Partial<IntelligenceFacts> = {}): IntelligenceFacts {
  return { ...BASE_FACTS, ...overrides };
}

/**
 * Runs the same real computation pipeline `buildIntelligenceFacts()` does
 * (`computePortfolioMetrics`/`getPortfolioIntelligence`/
 * `computeStressScenarios`) over caller-supplied raw holdings — the most
 * realistic fixture for evaluators that depend on those derived numbers
 * (Portfolio Health, Concentration, Diversification, Stress Exposure,
 * Performance Driver/Drag).
 */
export function buildFactsFromHoldings(
  rawHoldings: PortfolioHolding[],
  options: {
    cashBalance?: number;
    exchangeRates?: Record<string, number>;
    historicalPricesBySymbol?: Record<string, AssetChartPoint[]>;
  } = {},
): IntelligenceFacts {
  const cashBalance = options.cashBalance ?? 0;
  const exchangeRates = options.exchangeRates ?? {};

  const metrics = computePortfolioMetrics(rawHoldings, cashBalance, exchangeRates);
  const portfolioIntelligence = getPortfolioIntelligence({
    holdings: rawHoldings,
    cashBalance,
    exchangeRates,
  });
  const stressScenarios = computeStressScenarios(rawHoldings, metrics.totalBalance);

  const holdings: HoldingFact[] = rawHoldings.map((holding) => ({
    symbol: holding.symbol,
    name: holding.name,
    currency: holding.currency,
    weightPercent: metrics.totalBalance > 0 ? (holding.totalValue / metrics.totalBalance) * 100 : 0,
    currentPrice: holding.currentPrice,
    totalReturnPercent: holding.totalReturnPercent,
    totalReturn: holding.totalReturn,
    historicalPrices: options.historicalPricesBySymbol?.[holding.symbol] ?? [],
  }));

  return buildMinimalFacts({
    hasPortfolio: rawHoldings.length > 0,
    metrics,
    portfolioIntelligence,
    holdings,
    stressScenarios,
  });
}

/**
 * A synthetic-but-real-shaped daily price series with a controllable
 * volatility "regime" — the most recent `volatileDays` days get a much
 * larger daily swing than the rest, so `computeVolatilityStats()` sees a
 * genuinely elevated recent percentile. Deterministic (no `Math.random`) so
 * tests are reproducible. Not real market data, and never imported by
 * production code.
 */
export function buildSyntheticPriceSeries(options: {
  days?: number;
  basePrice?: number;
  volatileDays?: number;
  volatileSwing?: number;
  calmSwing?: number;
}): AssetChartPoint[] {
  const {
    days = 300,
    basePrice = 100,
    volatileDays = 0,
    volatileSwing = 0.06,
    calmSwing = 0.005,
  } = options;

  const points: AssetChartPoint[] = [];
  let price = basePrice;
  for (let i = 0; i < days; i += 1) {
    const isVolatile = i >= days - volatileDays;
    const direction = i % 2 === 0 ? 1 : -1;
    const swing = isVolatile ? volatileSwing : calmSwing;
    price = price * (1 + direction * swing);
    points.push({ date: `day-${i}`, price });
  }
  return points;
}
