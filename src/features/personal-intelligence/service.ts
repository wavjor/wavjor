import "server-only";
import { resolveSession } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { getQuotes, type MarketQuote } from "@/lib/market-data";
import {
  computePortfolioMetrics,
  computeStressScenarios,
  convertHoldingValueToUsd,
} from "@/lib/portfolio-metrics";
import { formatCurrency, formatPercent, formatRelativeTime } from "@/lib/utils";
import { searchNews } from "@/lib/news-data";
import { mockAssets } from "@/lib/mock-assets-data";
import { buildPersonalIntelligenceContext } from "@/features/personal-intelligence/context-builder";
import { buildHolding, mockHoldings, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { PersonalIntelligenceContext } from "@/features/ai-analysis/types";
import type {
  ConcentrationInsight,
  ForwardConsideration,
  ForwardConsiderationImpact,
  ForwardConsiderationsInput,
  OpportunityStrength,
  PersonalMarketInsight,
  PersonalMarketInsightsInput,
  PersonalOpportunitiesInput,
  PersonalOpportunity,
  PersonalRelevance,
  PersonalSummary,
  PersonalSummaryInput,
  PersonalSummaryItem,
  PortfolioIntelligence,
  PortfolioIntelligenceInput,
  PortfolioMover,
  PortfolioRiskObservation,
  WatchlistChange,
  WatchlistIntelligence,
  WatchlistIntelligenceInput,
  WatchlistMover,
} from "@/features/personal-intelligence/types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * The Personal Intelligence layer's server-only computation module — same
 * role as `features/ai-analysis/service.ts` (deterministic today, ready for
 * a future AI-enriched pass without any consumer needing to change), except
 * scoped to *this user's own* portfolio/watchlist/news/alerts rather than
 * general market/asset analysis. Every function here is a pure derivation
 * over data the caller already fetched (via `useLivePortfolio()` etc.) —
 * this module makes no Supabase/FMP calls of its own and reuses
 * `computePortfolioMetrics` rather than re-deriving allocation/health/risk.
 */

const MAX_MOVERS = 3;
/** A single category above this share of the portfolio is flagged as a concentration risk. */
const CONCENTRATION_RISK_THRESHOLD = 40;
/** Below the risk threshold but still worth surfacing as something to watch. */
const CONCENTRATION_WATCH_THRESHOLD = 25;
/** A single holding (not just a category) above this share is called out on its own. */
const SINGLE_HOLDING_RISK_THRESHOLD = 30;

function buildMover(
  holding: PortfolioHolding,
  exchangeRates: Record<string, number>,
  totalBalance: number,
): PortfolioMover {
  const usdReturn = convertHoldingValueToUsd(holding, holding.totalReturn, exchangeRates);
  const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
  return {
    symbol: holding.symbol,
    name: holding.name,
    totalReturn: usdReturn,
    totalReturnPercent: holding.totalReturnPercent,
    weightPercent: totalBalance > 0 ? (usdValue / totalBalance) * 100 : 0,
  };
}

function computeMovers(
  holdings: PortfolioHolding[],
  exchangeRates: Record<string, number>,
  totalBalance: number,
): { topContributors: PortfolioMover[]; topDetractors: PortfolioMover[] } {
  const movers = holdings.map((holding) => buildMover(holding, exchangeRates, totalBalance));

  const topContributors = movers
    .filter((mover) => mover.totalReturn > 0)
    .sort((a, b) => b.totalReturn - a.totalReturn)
    .slice(0, MAX_MOVERS);

  const topDetractors = movers
    .filter((mover) => mover.totalReturn < 0)
    .sort((a, b) => a.totalReturn - b.totalReturn)
    .slice(0, MAX_MOVERS);

  return { topContributors, topDetractors };
}

function computeConcentration(
  allocation: ReturnType<typeof computePortfolioMetrics>["allocation"],
): ConcentrationInsight[] {
  return allocation
    .filter((slice) => slice.percent >= CONCENTRATION_WATCH_THRESHOLD)
    .map((slice) => {
      const severity = slice.percent >= CONCENTRATION_RISK_THRESHOLD ? "risk" : "info";
      const description =
        severity === "risk"
          ? `${slice.label} makes up ${slice.percent.toFixed(1)}% of your portfolio — above typical single-category diversification guidelines.`
          : `${slice.label} is a significant share of your portfolio at ${slice.percent.toFixed(1)}%, worth keeping an eye on.`;
      return { label: slice.label, percent: slice.percent, severity, description };
    });
}

function computeRiskObservations(
  holdings: PortfolioHolding[],
  metrics: ReturnType<typeof computePortfolioMetrics>,
  movers: { topContributors: PortfolioMover[]; topDetractors: PortfolioMover[] },
): PortfolioRiskObservation[] {
  const observations: PortfolioRiskObservation[] = [];

  if (metrics.riskRating === "elevated") {
    observations.push({
      label: "Elevated concentration risk",
      description: `Diversification index is ${metrics.diversificationIndex}/100 — your holdings are concentrated enough to swing with a small number of positions.`,
      severity: "risk",
    });
  } else if (metrics.riskRating === "moderate") {
    observations.push({
      label: "Moderate concentration",
      description: `Diversification index is ${metrics.diversificationIndex}/100 — reasonably spread, with room to diversify further.`,
      severity: "info",
    });
  } else if (holdings.length > 0) {
    observations.push({
      label: "Well diversified",
      description: `Diversification index is ${metrics.diversificationIndex}/100 — no single position or category dominates your portfolio.`,
      severity: "opportunity",
    });
  }

  const dominantHolding = [...movers.topContributors, ...movers.topDetractors]
    .sort((a, b) => b.weightPercent - a.weightPercent)
    .find((mover) => mover.weightPercent >= SINGLE_HOLDING_RISK_THRESHOLD);
  if (dominantHolding) {
    observations.push({
      label: `${dominantHolding.symbol} concentration`,
      description: `${dominantHolding.symbol} alone makes up ${dominantHolding.weightPercent.toFixed(1)}% of your portfolio — a move in this single position has an outsized effect on your total balance.`,
      severity: "risk",
    });
  }

  return observations;
}

export function getPortfolioIntelligence(input: PortfolioIntelligenceInput): PortfolioIntelligence {
  const { holdings, cashBalance, exchangeRates = {} } = input;
  const metrics = computePortfolioMetrics(holdings, cashBalance, exchangeRates);
  const movers = computeMovers(holdings, exchangeRates, metrics.totalBalance);

  return {
    topContributors: movers.topContributors,
    topDetractors: movers.topDetractors,
    concentration: computeConcentration(metrics.allocation),
    riskObservations: computeRiskObservations(holdings, metrics, movers),
    healthScore: metrics.healthScore,
    healthLevel: metrics.healthLevel,
    diversificationIndex: metrics.diversificationIndex,
    riskRating: metrics.riskRating,
    generatedAt: new Date().toISOString(),
  };
}

/** A day-of move at or beyond this magnitude is "significant" enough to surface — same order of magnitude as the deterministic AI provider's "Strong move" band (`momentumLabel` in `providers/deterministic-provider.ts`) and the mock alert rule example ("Daily move of 5% or more"), just slightly more sensitive since this is a watch signal, not a fired alert. */
const SIGNIFICANT_MOVE_THRESHOLD_PERCENT = 3;
const MAX_WATCHLIST_MOVERS = 5;
const RECENT_CHANGE_WINDOW_DAYS = 7;
const MAX_RECENT_CHANGES = 5;

function buildWatchlistMovers(quotes: Map<string, MarketQuote>): {
  positiveMovers: WatchlistMover[];
  negativeMovers: WatchlistMover[];
} {
  const movers: WatchlistMover[] = [];

  for (const quote of quotes.values()) {
    if (Math.abs(quote.changePercent) < SIGNIFICANT_MOVE_THRESHOLD_PERCENT) continue;
    movers.push({
      symbol: quote.symbol,
      name: quote.name,
      price: quote.price,
      changePercent: quote.changePercent,
      currency: quote.currency,
      severity: quote.changePercent >= 0 ? "opportunity" : "risk",
    });
  }

  const positiveMovers = movers
    .filter((mover) => mover.changePercent >= 0)
    .sort((a, b) => b.changePercent - a.changePercent)
    .slice(0, MAX_WATCHLIST_MOVERS);

  const negativeMovers = movers
    .filter((mover) => mover.changePercent < 0)
    .sort((a, b) => a.changePercent - b.changePercent)
    .slice(0, MAX_WATCHLIST_MOVERS);

  return { positiveMovers, negativeMovers };
}

/** Real `watchlist_items.created_at` only — never called for dev-preview (see `getWatchlistIntelligence`), which has no real per-symbol rows to read a timestamp from. */
async function computeRecentChanges(
  supabase: SupabaseServerClient,
  userId: string,
  symbols: string[],
): Promise<WatchlistChange[]> {
  const { data: rows } = await supabase
    .from("watchlist_items")
    .select("symbol, created_at")
    .eq("user_id", userId)
    .in("symbol", symbols);

  const cutoffMs = Date.now() - RECENT_CHANGE_WINDOW_DAYS * 24 * 60 * 60_000;

  return (rows ?? [])
    .filter((row) => new Date(row.created_at).getTime() >= cutoffMs)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, MAX_RECENT_CHANGES)
    .map((row) => ({
      symbol: row.symbol,
      addedAt: row.created_at,
      label: `Added ${formatRelativeTime(row.created_at)}`,
    }));
}

/**
 * Unlike `getPortfolioIntelligence` (a pure function over caller-supplied
 * data), this one is self-contained — same shape as
 * `features/alerts/trigger-engine.ts`'s `runAlertCheckForSession`: it
 * resolves its own session and fetches its own data, because a watchlist
 * symbol list alone (what the client's `useWatchlistStore` holds) carries
 * neither live prices nor `created_at`. Reuses `getQuotes()` — the exact
 * function `/api/market-data` itself calls — rather than fetching FMP data
 * a second way.
 */
export async function getWatchlistIntelligence(
  input: WatchlistIntelligenceInput,
): Promise<WatchlistIntelligence> {
  const generatedAt = new Date().toISOString();

  if (input.symbols.length === 0) {
    return { positiveMovers: [], negativeMovers: [], recentChanges: [], generatedAt };
  }

  const { user, supabase } = await resolveSession();
  const quotes = await getQuotes(input.symbols);
  const { positiveMovers, negativeMovers } = buildWatchlistMovers(quotes);

  // Dev-preview's watchlist is a hardcoded constant, not real
  // `watchlist_items` rows — there's no genuine `created_at` to read, so
  // recent changes stay empty rather than inventing a fake timestamp.
  const recentChanges = user ? await computeRecentChanges(supabase, user.id, input.symbols) : [];

  return { positiveMovers, negativeMovers, recentChanges, generatedAt };
}

/** Cap on how many articles are requested per unique symbol from `searchNews` — mirrors that function's own per-symbol slicing, just bounding the total fetch for a user with many personal symbols. */
const PER_SYMBOL_NEWS_LIMIT = 3;
const MAX_PERSONAL_INSIGHTS = 8;

function resolveInsightAssetName(
  symbol: string,
  portfolioNameBySymbol: Map<string, string>,
): string {
  const heldName = portfolioNameBySymbol.get(symbol);
  if (heldName) return heldName;
  return mockAssets.find((asset) => asset.symbol === symbol)?.name ?? symbol;
}

/**
 * `NewsItem.publishedAt` (`lib/news-data.ts`) is already the pre-formatted
 * relative string `formatRelativeTime` produces ("Just now" / "N min ago" /
 * "N hr ago" / "N day(s) ago") — the news layer doesn't expose the
 * underlying ISO timestamp on `NewsItem`. Parsed back into an approximate
 * minutes-ago figure purely to order this list by recency, using the same
 * real metadata every item already carries, not a second timestamp source.
 */
function estimateMinutesAgo(publishedAt: string): number {
  if (publishedAt === "Just now") return 0;
  const match = /^(\d+)\s+(min|hr|day)s?\s+ago$/.exec(publishedAt);
  if (!match) return Number.MAX_SAFE_INTEGER;
  const value = Number(match[1]);
  if (match[2] === "min") return value;
  if (match[2] === "hr") return value * 60;
  return value * 60 * 24;
}

/**
 * The Personal Market Insights slice — real news from `searchNews()` (the
 * exact same function `/news`'s symbol filter and Asset Detail's "Related
 * news" panel use), filtered to articles that actually mention a symbol in
 * this user's own portfolio or watchlist. Pure over its input like
 * `getPortfolioIntelligence` (no Supabase read of its own) since the caller
 * already has holdings/watchlist symbols from `usePortfolioStore`/
 * `useWatchlistStore` — but still async/I-O-performing because fetching the
 * news itself can't be pre-computed client-side.
 *
 * Ranking: portfolio-held symbols always outrank watchlist-only symbols
 * (per-item `relevance`), then more recent articles rank first within the
 * same tier — a plain, inspectable two-key sort, not an opaque AI score.
 */
export async function getPersonalMarketInsights(
  input: PersonalMarketInsightsInput,
): Promise<PersonalMarketInsight[]> {
  const portfolioNameBySymbol = new Map(
    input.portfolioHoldings.map((holding) => [holding.symbol, holding.name] as const),
  );
  const portfolioSymbols = new Set(portfolioNameBySymbol.keys());
  const watchlistSymbols = new Set(input.watchlistSymbols);
  // Union, deduplicated — a symbol held in both portfolio and watchlist is only fetched once.
  const allSymbols = Array.from(new Set([...portfolioSymbols, ...watchlistSymbols]));

  if (allSymbols.length === 0) return [];

  const items = await searchNews({
    symbols: allSymbols,
    limit: allSymbols.length * PER_SYMBOL_NEWS_LIMIT,
  });

  const insightsById = new Map<string, PersonalMarketInsight>();

  for (const item of items) {
    // `item.symbols` is empty only in edge cases neither the real FMP path
    // nor the mock fallback actually produces (see `mapFmpEntry`/
    // `getMockNewsForSymbol`) — falls back to the full query set rather
    // than silently dropping the article.
    const relevantSymbols = item.symbols.length > 0 ? item.symbols : allSymbols;
    const matchesPortfolio = relevantSymbols.some((symbol) => portfolioSymbols.has(symbol));
    const matchesWatchlist = relevantSymbols.some((symbol) => watchlistSymbols.has(symbol));
    if (!matchesPortfolio && !matchesWatchlist) continue;

    const anchorSymbol =
      relevantSymbols.find((symbol) => portfolioSymbols.has(symbol)) ??
      relevantSymbols.find((symbol) => watchlistSymbols.has(symbol)) ??
      relevantSymbols[0];
    const relevanceReason = matchesPortfolio
      ? `You hold ${anchorSymbol} in your portfolio.`
      : `${anchorSymbol} is on your watchlist.`;

    const existing = insightsById.get(item.id);
    if (existing) {
      // Same article surfaced via more than one symbol query — merge flags
      // rather than keep only the first-seen copy, and let a portfolio
      // match upgrade an already-recorded watchlist-only entry.
      insightsById.set(item.id, {
        ...existing,
        isPortfolioHolding: existing.isPortfolioHolding || matchesPortfolio,
        isWatchlisted: existing.isWatchlisted || matchesWatchlist,
        relevance:
          existing.relevance === "portfolio" || matchesPortfolio ? "portfolio" : "watchlist",
      });
      continue;
    }

    const relevance: PersonalRelevance = matchesPortfolio ? "portfolio" : "watchlist";
    insightsById.set(item.id, {
      id: item.id,
      symbol: anchorSymbol,
      name: resolveInsightAssetName(anchorSymbol, portfolioNameBySymbol),
      headline: item.headline,
      source: item.source,
      publishedAt: item.publishedAt,
      url: item.url,
      category: null,
      isPortfolioHolding: matchesPortfolio,
      isWatchlisted: matchesWatchlist,
      relevance,
      relevanceReason,
    });
  }

  return Array.from(insightsById.values())
    .sort((a, b) => {
      if (a.relevance !== b.relevance) return a.relevance === "portfolio" ? -1 : 1;
      return estimateMinutesAgo(a.publishedAt) - estimateMinutesAgo(b.publishedAt);
    })
    .slice(0, MAX_PERSONAL_INSIGHTS);
}

/** "What matters to me today?" shows at most this many items — the point is prioritization, not a fourth full list. */
const MAX_SUMMARY_ITEMS = 5;

/**
 * Priority 1 — the single most severe portfolio-wide risk observation, plus
 * (separately) the single most concentrated category, if either crosses
 * `getPortfolioIntelligence`'s own "risk" severity threshold. Reads
 * `riskObservations`/`concentration` as-is; no new threshold or scoring
 * logic here.
 */
function buildPortfolioRiskCandidates(intelligence: PortfolioIntelligence): PersonalSummaryItem[] {
  const items: PersonalSummaryItem[] = [];

  const riskObservation = intelligence.riskObservations.find(
    (observation) => observation.severity === "risk",
  );
  if (riskObservation) {
    items.push({
      category: "portfolio-risk",
      severity: "risk",
      title: riskObservation.label,
      description: riskObservation.description,
      symbol: null,
      source: null,
      priority: 1,
    });
  }

  const concentrationRisk = intelligence.concentration.find(
    (insight) => insight.severity === "risk",
  );
  if (concentrationRisk) {
    items.push({
      category: "portfolio-risk",
      severity: "risk",
      title: `${concentrationRisk.label} concentration`,
      description: concentrationRisk.description,
      symbol: null,
      source: null,
      priority: 1,
    });
  }

  return items;
}

/**
 * Priority 2 — the single largest contributor and single largest detractor
 * from `topContributors[0]`/`topDetractors[0]`. Worded as "largest
 * unrealized gain/loss" (total P/L since purchase), not "today" — these
 * movers are ranked by `totalReturn`, not an intraday change, and this
 * summary never reframes a number as something the underlying data doesn't
 * actually represent.
 */
function buildPortfolioPerformanceCandidates(
  intelligence: PortfolioIntelligence,
): PersonalSummaryItem[] {
  const items: PersonalSummaryItem[] = [];

  const topContributor = intelligence.topContributors[0];
  if (topContributor) {
    items.push({
      category: "portfolio-performance",
      severity: "opportunity",
      title: `${topContributor.symbol} is your top contributor`,
      description: `Your largest unrealized gain: ${formatPercent(topContributor.totalReturnPercent)} (${formatCurrency(topContributor.totalReturn)}), ${topContributor.weightPercent.toFixed(1)}% of your portfolio.`,
      symbol: topContributor.symbol,
      source: null,
      priority: 2,
    });
  }

  const topDetractor = intelligence.topDetractors[0];
  if (topDetractor) {
    items.push({
      category: "portfolio-performance",
      severity: "risk",
      title: `${topDetractor.symbol} is your top detractor`,
      description: `Your largest unrealized loss: ${formatPercent(topDetractor.totalReturnPercent)} (${formatCurrency(topDetractor.totalReturn)}), ${topDetractor.weightPercent.toFixed(1)}% of your portfolio.`,
      symbol: topDetractor.symbol,
      source: null,
      priority: 2,
    });
  }

  return items;
}

/** Priority 3 — the single strongest positive and negative mover from `positiveMovers[0]`/`negativeMovers[0]`, both already thresholded/sorted by `getWatchlistIntelligence`. */
function buildWatchlistMovementCandidates(
  intelligence: WatchlistIntelligence,
): PersonalSummaryItem[] {
  const items: PersonalSummaryItem[] = [];

  const topGainer = intelligence.positiveMovers[0];
  if (topGainer) {
    items.push({
      category: "watchlist-movement",
      severity: "opportunity",
      title: `${topGainer.symbol} moved ${formatPercent(topGainer.changePercent)} today`,
      description: `${topGainer.name} is trading at ${formatCurrency(topGainer.price, { currency: topGainer.currency })} — a significant move on your watchlist.`,
      symbol: topGainer.symbol,
      source: null,
      priority: 3,
    });
  }

  const topLoser = intelligence.negativeMovers[0];
  if (topLoser) {
    items.push({
      category: "watchlist-movement",
      severity: "risk",
      title: `${topLoser.symbol} moved ${formatPercent(topLoser.changePercent)} today`,
      description: `${topLoser.name} is trading at ${formatCurrency(topLoser.price, { currency: topLoser.currency })} — a significant move on your watchlist.`,
      symbol: topLoser.symbol,
      source: null,
      priority: 3,
    });
  }

  return items;
}

/**
 * Priority 4/5 — the single highest-ranked portfolio-relevant article and
 * single highest-ranked watchlist-only article from `marketInsights`, which
 * `getPersonalMarketInsights` has *already* sorted portfolio-tier-first then
 * by recency — `.find()` here just takes the first match per tier, no
 * re-ranking.
 */
function buildMarketNewsCandidates(marketInsights: PersonalMarketInsight[]): PersonalSummaryItem[] {
  const items: PersonalSummaryItem[] = [];

  const portfolioNews = marketInsights.find((insight) => insight.relevance === "portfolio");
  if (portfolioNews) {
    items.push({
      category: "market-news",
      severity: "info",
      title: portfolioNews.headline,
      description: `${portfolioNews.source} · ${portfolioNews.publishedAt}`,
      symbol: portfolioNews.symbol,
      source: portfolioNews.source,
      priority: 4,
    });
  }

  const watchlistNews = marketInsights.find(
    (insight) => insight.relevance === "watchlist" && insight.id !== portfolioNews?.id,
  );
  if (watchlistNews) {
    items.push({
      category: "market-news",
      severity: "info",
      title: watchlistNews.headline,
      description: `${watchlistNews.source} · ${watchlistNews.publishedAt}`,
      symbol: watchlistNews.symbol,
      source: watchlistNews.source,
      priority: 5,
    });
  }

  return items;
}

/**
 * Deterministic waterfall, not a merged/re-sorted pool: candidates are
 * generated in the exact category order the product spec asked for
 * (portfolio risk → portfolio performance → watchlist movement → portfolio
 * news → watchlist news), concatenated in that order, then capped to
 * `MAX_SUMMARY_ITEMS` — so "priority" is always explainable as "which
 * category produced it," never an opaque combined score.
 *
 * Exported (Personal Intelligence V2 Phase 3) so a caller that already
 * needs the three intermediate results for its own purposes — see
 * `getPersonalAiBriefingAction` (`actions.ts`), which also needs them for
 * `buildPersonalIntelligenceContext()` — can derive the same summary items
 * `getPersonalSummary()` below produces without calling
 * `getPortfolioIntelligence`/`getWatchlistIntelligence`/
 * `getPersonalMarketInsights` a second time. Behavior is unchanged; only
 * visibility widened.
 */
export function buildPersonalSummaryItems(
  portfolioIntelligence: PortfolioIntelligence,
  watchlistIntelligence: WatchlistIntelligence,
  marketInsights: PersonalMarketInsight[],
): PersonalSummaryItem[] {
  const candidates = [
    ...buildPortfolioRiskCandidates(portfolioIntelligence),
    ...buildPortfolioPerformanceCandidates(portfolioIntelligence),
    ...buildWatchlistMovementCandidates(watchlistIntelligence),
    ...buildMarketNewsCandidates(marketInsights),
  ];

  return candidates.slice(0, MAX_SUMMARY_ITEMS);
}

/**
 * The Personal Summary composite — "What matters to me today?" Calls the
 * three existing Personal Intelligence functions directly rather than
 * re-deriving any of their math: `getPortfolioIntelligence` (sync, pure),
 * `getWatchlistIntelligence`/`getPersonalMarketInsights` (async, run
 * concurrently via `Promise.all` since neither depends on the other's
 * result) — one composite server round-trip for the whole card instead of
 * three separate client fetches.
 */
export async function getPersonalSummary(input: PersonalSummaryInput): Promise<PersonalSummary> {
  const { holdings, cashBalance, exchangeRates = {}, watchlistSymbols } = input;
  const portfolioHoldingsForNews = holdings.map((holding) => ({
    symbol: holding.symbol,
    name: holding.name,
  }));

  const [portfolioIntelligence, watchlistIntelligence, marketInsights] = await Promise.all([
    getPortfolioIntelligence({ holdings, cashBalance, exchangeRates }),
    getWatchlistIntelligence({ symbols: watchlistSymbols }),
    getPersonalMarketInsights({ portfolioHoldings: portfolioHoldingsForNews, watchlistSymbols }),
  ]);

  return {
    items: buildPersonalSummaryItems(portfolioIntelligence, watchlistIntelligence, marketInsights),
    generatedAt: new Date().toISOString(),
  };
}

/** A move at or beyond this magnitude reads as a "strong" opportunity signal; below `OPPORTUNITY_MODERATE_THRESHOLD` it's "watch" only. Same three-tier idea as `PersonalIntelligenceSeverity`, just for magnitude rather than direction. */
const OPPORTUNITY_STRONG_THRESHOLD_PERCENT = 15;
const OPPORTUNITY_MODERATE_THRESHOLD_PERCENT = 5;
const MAX_OPPORTUNITIES = 4;

function strengthFromPercent(percent: number): OpportunityStrength {
  const magnitude = Math.abs(percent);
  if (magnitude >= OPPORTUNITY_STRONG_THRESHOLD_PERCENT) return "strong";
  if (magnitude >= OPPORTUNITY_MODERATE_THRESHOLD_PERCENT) return "moderate";
  return "watch";
}

/** Top real unrealized gainers, reframed as "momentum" signals — same `topContributors` `getPersonalSummary` already ranks, just not capped to one item. */
function buildPortfolioOpportunities(intelligence: PortfolioIntelligence): PersonalOpportunity[] {
  return intelligence.topContributors.slice(0, 2).map((mover) => ({
    symbol: mover.symbol,
    name: mover.name,
    signal: "momentum",
    signalLabel: "Momentum",
    reason: `Up ${formatPercent(mover.totalReturnPercent)} (${formatCurrency(mover.totalReturn)}) since purchase — one of your strongest positions right now.`,
    changePercent: mover.totalReturnPercent,
    weightPercent: mover.weightPercent,
    strength: strengthFromPercent(mover.totalReturnPercent),
    source: "portfolio",
  }));
}

/** Real watchlist movers already thresholded by `getWatchlistIntelligence`, reframed as "market shift" signals. */
function buildWatchlistOpportunities(intelligence: WatchlistIntelligence): PersonalOpportunity[] {
  return intelligence.positiveMovers.slice(0, 2).map((mover) => ({
    symbol: mover.symbol,
    name: mover.name,
    signal: "market-shift",
    signalLabel: "Market shift",
    reason: `${mover.name} is trading at ${formatCurrency(mover.price, { currency: mover.currency })}, up ${formatPercent(mover.changePercent)} today — a notable move on your watchlist.`,
    changePercent: mover.changePercent,
    weightPercent: null,
    strength: strengthFromPercent(mover.changePercent),
    source: "watchlist",
  }));
}

/** The one `riskObservations` entry `computeRiskObservations` tags `severity: "opportunity"` ("well diversified") — a portfolio-wide signal, not anchored to a symbol. */
function buildDiversificationOpportunities(
  intelligence: PortfolioIntelligence,
): PersonalOpportunity[] {
  const observation = intelligence.riskObservations.find((item) => item.severity === "opportunity");
  if (!observation) return [];

  return [
    {
      symbol: null,
      name: null,
      signal: "diversification",
      signalLabel: "Diversification",
      reason: observation.description,
      changePercent: null,
      weightPercent: null,
      strength: "moderate",
      source: "diversification",
    },
  ];
}

/**
 * "Senin İçin Fırsatlar" composite — reuses the exact same Portfolio/
 * Watchlist Intelligence outputs `getPersonalSummary` already computes, just
 * filtered and framed as opportunity signals instead of a prioritized daily
 * digest. Every item traces back to a real `totalReturnPercent`/
 * `changePercent`/diversification observation — never an independent score,
 * and deliberately never a buy/sell instruction (see `signalLabel`/`reason`
 * wording).
 */
export async function getPersonalOpportunities(
  input: PersonalOpportunitiesInput,
): Promise<PersonalOpportunity[]> {
  const { holdings, cashBalance, exchangeRates = {}, watchlistSymbols } = input;
  const portfolioIntelligence = getPortfolioIntelligence({ holdings, cashBalance, exchangeRates });
  const watchlistIntelligence = await getWatchlistIntelligence({ symbols: watchlistSymbols });

  return [
    ...buildPortfolioOpportunities(portfolioIntelligence),
    ...buildWatchlistOpportunities(watchlistIntelligence),
    ...buildDiversificationOpportunities(portfolioIntelligence),
  ].slice(0, MAX_OPPORTUNITIES);
}

const MAX_FORWARD_CONSIDERATIONS = 3;
/** Cash below this share of total balance reads as a "Low" liquidity consideration, matching `getPortfolioIntelligence`'s own real thresholds in spirit (see `CONCENTRATION_WATCH_THRESHOLD` above). */
const LOW_CASH_THRESHOLD_PERCENT = 10;
const SCENARIO_HIGH_IMPACT_PERCENT = 5;
const SCENARIO_MEDIUM_IMPACT_PERCENT = 1.5;

/** The single largest real category weighting, reframed as a forward-looking exposure consideration — reuses `concentration[0]`, never re-derives it. */
function buildExposureConsideration(
  intelligence: PortfolioIntelligence,
): ForwardConsideration | null {
  const top = intelligence.concentration[0];
  if (!top) return null;

  return {
    topic: "exposure",
    title: `${top.label.toUpperCase()} EXPOSURE`,
    impact: top.severity === "risk" ? "High" : "Medium",
    description: `${top.label} represents ${top.percent.toFixed(1)}% of your portfolio. Continued strength or weakness here could meaningfully move your overall balance.`,
    percent: top.percent,
  };
}

/** Real cash-to-total-balance ratio — the exact same numerator/denominator `computePortfolioMetrics` already produces, just expressed as a percent here instead of a dollar figure. */
function buildCashConsideration(
  cashBalance: number,
  totalBalance: number,
): ForwardConsideration | null {
  if (totalBalance <= 0) return null;
  const cashPercent = (cashBalance / totalBalance) * 100;
  const isLow = cashPercent < LOW_CASH_THRESHOLD_PERCENT;

  return {
    topic: "cash",
    title: "CASH POSITION",
    impact: isLow ? "Low" : "Medium",
    description: isLow
      ? `Cash represents ${cashPercent.toFixed(1)}% of your portfolio. Future opportunities may require additional liquidity.`
      : `Cash represents ${cashPercent.toFixed(1)}% of your portfolio — a reasonable buffer to act on future opportunities.`,
    percent: cashPercent,
  };
}

/** The single most consequential real stress scenario from `computeStressScenarios` (`lib/portfolio-metrics.ts`, reused not duplicated) — the same simulation the AI Analysis page's Stress Test panel runs, reframed as a forward-looking consideration rather than a live "what-if" tool. */
function buildScenarioConsideration(
  holdings: PortfolioHolding[],
  totalBalance: number,
): ForwardConsideration | null {
  if (holdings.length === 0 || totalBalance <= 0) return null;

  const scenarios = computeStressScenarios(holdings, totalBalance).filter(
    (scenario) => scenario.impactValue !== 0,
  );
  if (scenarios.length === 0) return null;

  const scenario = scenarios.reduce((worst, current) =>
    Math.abs(current.impactPercent) > Math.abs(worst.impactPercent) ? current : worst,
  );
  const magnitude = Math.abs(scenario.impactPercent);
  const impact: ForwardConsiderationImpact =
    magnitude >= SCENARIO_HIGH_IMPACT_PERCENT
      ? "High"
      : magnitude >= SCENARIO_MEDIUM_IMPACT_PERCENT
        ? "Medium"
        : "Low";

  return {
    topic: "scenario",
    title: "SCENARIO TO CONSIDER",
    impact,
    description: `${scenario.label}, your portfolio's estimated impact would be ${formatCurrency(scenario.impactValue)} (${formatPercent(scenario.impactPercent)}). Continued volatility in this area could increase how much your balance swings day to day.`,
    percent: null,
  };
}

/**
 * "Portföyün İçin Gelecekte Neyi Düşünmelisin?" composite — every row is a
 * real number reframed as a probabilistic consideration, never a
 * deterministic forecast (see each builder's wording: "could," "may,"
 * never "will"). No earnings-calendar row is included — this app has no
 * real earnings-date data source yet, and inventing one would violate the
 * no-fabricated-financial-claims rule.
 */
export async function getForwardConsiderations(
  input: ForwardConsiderationsInput,
): Promise<ForwardConsideration[]> {
  const { holdings, cashBalance, exchangeRates = {} } = input;
  const metrics = computePortfolioMetrics(holdings, cashBalance, exchangeRates);
  const portfolioIntelligence = getPortfolioIntelligence({ holdings, cashBalance, exchangeRates });

  const items: ForwardConsideration[] = [];
  const exposure = buildExposureConsideration(portfolioIntelligence);
  if (exposure) items.push(exposure);
  const cash = buildCashConsideration(cashBalance, metrics.totalBalance);
  if (cash) items.push(cash);
  const scenario = buildScenarioConsideration(holdings, metrics.totalBalance);
  if (scenario) items.push(scenario);

  return items.slice(0, MAX_FORWARD_CONSIDERATIONS);
}

/** Matches `(app)/layout.tsx`'s own dev-preview watchlist constant — duplicated here (not extracted to a shared file) rather than imported, since it's a single three-item literal used for the same "no real Supabase project to read from in preview" reason in exactly two places. */
const DEV_PREVIEW_WATCHLIST = ["NVDA", "BTC", "AAPL"];
/** Matches `hooks/use-live-portfolio.ts`'s/`features/ai-chat/actions.ts`'s own USDTRY fallback baseline. */
const FALLBACK_USDTRY = 34.5;

/**
 * Phase 6 security fix, shared helper: builds `PersonalSummaryInput`
 * entirely from this user's own database rows + live quotes, never from
 * client-supplied data — the same fix Ask Wavjor's `sendChatMessageAction`
 * already applied in Phase 5 (see that function's own doc comment in
 * `features/ai-chat/actions.ts`), now shared here so
 * `analyzePortfolioAction`/`getPersonalAiBriefingAction` (Phase 6) can reuse
 * it instead of a third copy of the same DB-fetch/live-price logic. Resolves
 * its own session (self-contained, same pattern as `getWatchlistIntelligence`
 * above) so identity can never be spoofed by a caller-supplied value —
 * mirrors `(app)/layout.tsx`'s own portfolio/watchlist fetch (same tables,
 * same "first portfolio" convention) and `useLivePortfolio()`'s own
 * live-price/USDTRY logic (same `getQuotes()` call `/api/market-data`
 * itself proxies to), not a second, parallel data-fetching mechanism.
 *
 * Returns the same dev-preview mock data `(app)/layout.tsx` seeds the shell
 * with when there's no real session, so preview mode's AI cards keep
 * showing a rich demo instead of degrading to "no holdings yet" — and
 * `null` only when there's genuinely no session at all. Every caller must
 * treat `null` as "nothing to build an AI context from," never fall back to
 * a client-supplied substitute.
 */
export async function getServerPersonalSummaryInput(): Promise<PersonalSummaryInput | null> {
  const { user, isPreview, supabase } = await resolveSession();

  if (!user) {
    if (!isPreview) return null;
    return {
      holdings: mockHoldings,
      cashBalance: 6242.5,
      exchangeRates: {},
      watchlistSymbols: DEV_PREVIEW_WATCHLIST,
    };
  }

  const [{ data: portfolioRows }, { data: watchlistRows }] = await Promise.all([
    supabase
      .from("portfolios")
      .select("id, cash_balance")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1),
    supabase.from("watchlist_items").select("symbol").eq("user_id", user.id),
  ]);

  const activePortfolio = portfolioRows?.[0] ?? null;
  const watchlistSymbols = (watchlistRows ?? []).map((row) => row.symbol);

  let storedHoldings: PortfolioHolding[] = [];
  let cashBalance = 0;

  if (activePortfolio) {
    cashBalance = Number(activePortfolio.cash_balance);
    const { data: holdingRows } = await supabase
      .from("portfolio_holdings")
      .select("*")
      .eq("portfolio_id", activePortfolio.id);

    storedHoldings = (holdingRows ?? []).map((row) =>
      buildHolding({
        symbol: row.symbol,
        name: row.name,
        shares: Number(row.quantity),
        avgPrice: Number(row.purchase_price),
        currentPrice: Number(row.current_price),
        currency: row.currency,
        assetType: row.asset_type,
      }),
    );
  }

  const needsUsdTry = storedHoldings.some((holding) => holding.currency === "TRY");
  const quoteSymbols = Array.from(
    new Set([
      ...storedHoldings.map((holding) => holding.symbol),
      ...(needsUsdTry ? ["USDTRY"] : []),
    ]),
  );
  const quotes =
    quoteSymbols.length > 0 ? await getQuotes(quoteSymbols) : new Map<string, MarketQuote>();

  const holdings = storedHoldings.map((holding) =>
    buildHolding({
      symbol: holding.symbol,
      name: holding.name,
      shares: holding.shares,
      avgPrice: holding.avgPrice,
      currentPrice: quotes.get(holding.symbol)?.price ?? holding.currentPrice,
      currency: holding.currency,
      assetType: holding.assetType,
    }),
  );

  return {
    holdings,
    cashBalance,
    exchangeRates: { TRY: quotes.get("USDTRY")?.price ?? FALLBACK_USDTRY },
    watchlistSymbols,
  };
}

/**
 * Personal Intelligence V2 Phase 4 — the one place that gathers all four V1
 * outputs and builds the AI-safe `PersonalIntelligenceContext` in a single
 * coordinated pass. Used by both `getPersonalAiBriefingAction()`
 * (Phase 3) and Ask Wavjor's `sendChatMessageAction()` (Phase 4), so
 * neither duplicates the other's `getWatchlistIntelligence()`/
 * `getPersonalMarketInsights()` calls — each of the three underlying
 * services still runs exactly once per call to this function, same
 * no-double-fetch guarantee `getPersonalSummary()` above already provides
 * for its own callers.
 */
export async function getPersonalIntelligenceContext(
  input: PersonalSummaryInput,
): Promise<PersonalIntelligenceContext> {
  const { holdings, cashBalance, exchangeRates = {}, watchlistSymbols } = input;
  const portfolioHoldingsForNews = holdings.map((holding) => ({
    symbol: holding.symbol,
    name: holding.name,
  }));

  const [portfolioIntelligence, watchlistIntelligence, marketInsights] = await Promise.all([
    getPortfolioIntelligence({ holdings, cashBalance, exchangeRates }),
    getWatchlistIntelligence({ symbols: watchlistSymbols }),
    getPersonalMarketInsights({ portfolioHoldings: portfolioHoldingsForNews, watchlistSymbols }),
  ]);

  const summaryItems = buildPersonalSummaryItems(
    portfolioIntelligence,
    watchlistIntelligence,
    marketInsights,
  );

  return buildPersonalIntelligenceContext({
    hasPortfolio: holdings.length > 0,
    hasWatchlist: watchlistSymbols.length > 0,
    portfolioIntelligence,
    watchlistIntelligence,
    marketInsights,
    summary: { items: summaryItems, generatedAt: new Date().toISOString() },
  });
}
