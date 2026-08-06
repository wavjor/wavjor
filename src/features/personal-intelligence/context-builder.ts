import "server-only";
import type {
  PersonalContextNewsItem,
  PersonalIntelligenceContext,
} from "@/features/ai-analysis/types";
import type {
  PersonalMarketInsight,
  PersonalSummary,
  PortfolioIntelligence,
  WatchlistIntelligence,
} from "@/features/personal-intelligence/types";

/**
 * Personal Intelligence V2 ("UNDERSTAND") — Phase 1: the Context Builder.
 * Converts Personal Intelligence V1's already-computed output into
 * `PersonalIntelligenceContext` (`features/ai-analysis/types.ts`), the one
 * AI-safe contract a future `AiProvider` method will consume (Phase 2 — not
 * implemented here; this module has no dependency on, and never imports,
 * anything AI-provider-related beyond the context type itself).
 *
 * This file performs zero I/O and calls none of
 * `getPortfolioIntelligence`/`getWatchlistIntelligence`/
 * `getPersonalMarketInsights`/`getPersonalSummary` itself — it only reshapes
 * their already-computed return values, so nothing here can duplicate a
 * fetch or recompute a fact those functions already own. The caller (a
 * future Phase 2 "use server" action) is responsible for obtaining the four
 * inputs below, ideally from one coordinated pass — e.g. mirroring
 * `getPersonalSummary`'s own internal `Promise.all` of the same three
 * underlying calls — rather than calling any of them twice. Every input is
 * expected to already be scoped to one `resolveSession()`-resolved user;
 * this module has no session/user-id parameter of its own to trust or
 * misuse.
 */

/**
 * An independent safety net so this module guarantees compactness on its
 * own, even if an upstream V1 cap ever changes — these are restated
 * ceilings, not new business thresholds (V1's own caps, e.g. `MAX_MOVERS`,
 * `MAX_SUMMARY_ITEMS` in `service.ts`, are already at or below these
 * values today).
 */
const MAX_CONTEXT_MOVERS = 3;
const MAX_CONTEXT_CONCENTRATION = 3;
const MAX_CONTEXT_RISK_OBSERVATIONS = 3;
const MAX_CONTEXT_WATCHLIST_MOVERS = 3;
const MAX_CONTEXT_WATCHLIST_CHANGES = 3;
const MAX_CONTEXT_NEWS = 5;
const MAX_CONTEXT_SUMMARY_ITEMS = 5;

export type PersonalIntelligenceContextInput = {
  /** Whether the user actually has a portfolio with holdings — `portfolioIntelligence` alone can't reliably signal this (an empty portfolio still produces a well-formed, if degenerate, `PortfolioIntelligence`; see `computePortfolioMetrics`'s own empty-allocation edge case). */
  hasPortfolio: boolean;
  /** Same reasoning as `hasPortfolio`, for the watchlist. */
  hasWatchlist: boolean;
  portfolioIntelligence: PortfolioIntelligence;
  watchlistIntelligence: WatchlistIntelligence;
  marketInsights: PersonalMarketInsight[];
  summary: PersonalSummary;
};

function toContextNewsItem(insight: PersonalMarketInsight): PersonalContextNewsItem {
  return {
    symbol: insight.symbol,
    headline: insight.headline,
    source: insight.source,
    publishedAt: insight.publishedAt,
    relevance: insight.relevance,
    relevanceReason: insight.relevanceReason,
  };
}

/**
 * Pure and deterministic: same input always produces the same output
 * shape, no randomness, no I/O, no AI call — independently testable with
 * plain fixture objects for `PortfolioIntelligence`/`WatchlistIntelligence`/
 * `PersonalMarketInsight[]`/`PersonalSummary`, no Supabase/session mocking
 * required.
 */
export function buildPersonalIntelligenceContext(
  input: PersonalIntelligenceContextInput,
): PersonalIntelligenceContext {
  const {
    hasPortfolio,
    hasWatchlist,
    portfolioIntelligence,
    watchlistIntelligence,
    marketInsights,
    summary,
  } = input;

  return {
    portfolio: hasPortfolio
      ? {
          overview: {
            healthScore: portfolioIntelligence.healthScore,
            healthLevel: portfolioIntelligence.healthLevel,
            diversificationIndex: portfolioIntelligence.diversificationIndex,
            riskRating: portfolioIntelligence.riskRating,
          },
          topContributors: portfolioIntelligence.topContributors.slice(0, MAX_CONTEXT_MOVERS),
          topDetractors: portfolioIntelligence.topDetractors.slice(0, MAX_CONTEXT_MOVERS),
          concentration: portfolioIntelligence.concentration.slice(0, MAX_CONTEXT_CONCENTRATION),
          riskObservations: portfolioIntelligence.riskObservations.slice(
            0,
            MAX_CONTEXT_RISK_OBSERVATIONS,
          ),
        }
      : null,
    watchlist: hasWatchlist
      ? {
          positiveMovers: watchlistIntelligence.positiveMovers.slice(
            0,
            MAX_CONTEXT_WATCHLIST_MOVERS,
          ),
          negativeMovers: watchlistIntelligence.negativeMovers.slice(
            0,
            MAX_CONTEXT_WATCHLIST_MOVERS,
          ),
          recentChanges: watchlistIntelligence.recentChanges.slice(
            0,
            MAX_CONTEXT_WATCHLIST_CHANGES,
          ),
        }
      : null,
    news: marketInsights.slice(0, MAX_CONTEXT_NEWS).map(toContextNewsItem),
    summary: summary.items.slice(0, MAX_CONTEXT_SUMMARY_ITEMS),
    generatedAt: new Date().toISOString(),
  };
}
