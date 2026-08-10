import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { PortfolioHealthLevel } from "@/lib/portfolio-metrics";
import type { RiskLevel } from "@/lib/mock-dashboard-data";

/**
 * Shared across every Personal Intelligence surface (portfolio/watchlist/
 * insights/alerts) so severity always reads consistently, matching the
 * existing `SmartAlertSeverity`/`PortfolioInsightSeverity` naming pattern
 * elsewhere in the app rather than inventing a fourth parallel enum.
 */
export type PersonalIntelligenceSeverity = "info" | "opportunity" | "risk";

/** A single holding's contribution to portfolio P/L, USD-normalized so it can be ranked across currencies (see `convertHoldingValueToUsd`). */
export type PortfolioMover = {
  symbol: string;
  name: string;
  totalReturn: number;
  totalReturnPercent: number;
  /** This holding's share of total portfolio balance, 0-100. */
  weightPercent: number;
};

export type ConcentrationInsight = {
  label: string;
  percent: number;
  severity: PersonalIntelligenceSeverity;
  description: string;
};

export type PortfolioRiskObservation = {
  label: string;
  description: string;
  severity: PersonalIntelligenceSeverity;
};

/**
 * The Portfolio Intelligence slice of Personal Intelligence — contributors/
 * detractors/concentration/risk, plus the same health/diversification/risk
 * numbers `computePortfolioMetrics` already produces (carried through, not
 * recomputed) so a consumer never needs both this and the raw metrics.
 */
export type PortfolioIntelligence = {
  topContributors: PortfolioMover[];
  topDetractors: PortfolioMover[];
  concentration: ConcentrationInsight[];
  riskObservations: PortfolioRiskObservation[];
  healthScore: number;
  healthLevel: PortfolioHealthLevel;
  diversificationIndex: number;
  riskRating: RiskLevel;
  generatedAt: string;
};

/** Mirrors `AiProvider`'s `PortfolioAnalysisInput` shape — same holdings/cash/rates callers already have from `useLivePortfolio()`. */
export type PortfolioIntelligenceInput = {
  holdings: PortfolioHolding[];
  cashBalance: number;
  exchangeRates?: Record<string, number>;
};

/** A watchlist symbol whose price moved enough today to be worth surfacing — built from a real `MarketQuote`, never a fabricated price. */
export type WatchlistMover = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  currency: "USD" | "TRY";
  severity: PersonalIntelligenceSeverity;
};

/**
 * A symbol added to the watchlist recently enough to call out — built from
 * `watchlist_items.created_at`. Additions only for V1: removed symbols are
 * hard-deleted with no audit trail today, so there's no real data to back a
 * "removed" entry yet.
 */
export type WatchlistChange = {
  symbol: string;
  addedAt: string;
  label: string;
};

/**
 * The Watchlist Intelligence slice of Personal Intelligence — significant
 * movers (split by direction, same shape as Portfolio Intelligence's
 * contributors/detractors) plus recent watchlist changes. No "unusual
 * activity"/volume field on purpose — `MarketQuote` carries no volume data,
 * and this module never fabricates a signal it can't back with real data.
 */
export type WatchlistIntelligence = {
  positiveMovers: WatchlistMover[];
  negativeMovers: WatchlistMover[];
  recentChanges: WatchlistChange[];
  generatedAt: string;
};

export type WatchlistIntelligenceInput = {
  symbols: string[];
  /**
   * Background User Pipeline Wiring — trusted sessionless access for
   * background execution (no cookies, no current-user session). When
   * present, `getWatchlistIntelligence` skips session resolution entirely
   * and reads this user's `watchlist_items` rows through the supplied
   * trusted client. Only ever constructed server-side (the client is a
   * server-only Supabase client — it cannot exist in browser code); never
   * populated from any client-supplied value.
   */
  trusted?: TrustedUserAccess;
};

/** An explicit, server-side-only (target user, trusted client) pair — the sessionless substitute for "the current session's user." */
export type TrustedUserAccess = {
  userId: string;
  client: SupabaseClient<Database>;
};

/** "portfolio" always outranks "watchlist" when ranking — see `getPersonalMarketInsights`'s sort. A plain literal, not a numeric score, so the ranking rule stays visible in the type itself rather than hidden behind an opaque number. */
export type PersonalRelevance = "portfolio" | "watchlist";

/**
 * One real news article annotated with this user's personal context — built
 * entirely from `NewsItem` (`lib/news-data.ts`) plus the user's own
 * portfolio/watchlist symbols, never a second/invented news source.
 */
export type PersonalMarketInsight = {
  /** The underlying `NewsItem.id` (its real article URL, or a stable mock id) — a real identifier, never a generated key, so the same article always dedupes/keys consistently. */
  id: string;
  symbol: string;
  name: string;
  headline: string;
  source: string;
  /** Pre-formatted relative string from `NewsItem`, unchanged — same value the global News feed shows for the same article. */
  publishedAt: string;
  url: string;
  /** FMP's news schema has no category/type field today — always `null`, never fabricated. Kept so a future richer news source can populate it without a type change. */
  category: string | null;
  isPortfolioHolding: boolean;
  isWatchlisted: boolean;
  relevance: PersonalRelevance;
  /** Plain-language reason, not an opaque score — e.g. "You hold NVDA in your portfolio." */
  relevanceReason: string;
};

export type PersonalMarketInsightsInput = {
  portfolioHoldings: { symbol: string; name: string }[];
  watchlistSymbols: string[];
};

export type PersonalSummaryCategory =
  "portfolio-risk" | "portfolio-performance" | "watchlist-movement" | "market-news";

/**
 * One prioritized line in the "What matters to me today?" composite —
 * always traceable back to a `PortfolioIntelligence`/`WatchlistIntelligence`/
 * `PersonalMarketInsight` field the three existing services already
 * computed, never a new/independent judgment. `priority` is the item's rank
 * in the final list (1 = shown first), assigned by `getPersonalSummary`'s
 * deterministic category ordering, not a numeric confidence score.
 */
export type PersonalSummaryItem = {
  category: PersonalSummaryCategory;
  severity: PersonalIntelligenceSeverity;
  title: string;
  description: string;
  symbol: string | null;
  source: string | null;
  priority: number;
};

export type PersonalSummary = {
  items: PersonalSummaryItem[];
  generatedAt: string;
};

/** Union of what `getPortfolioIntelligence`/`getWatchlistIntelligence`/`getPersonalMarketInsights` each need — the composite fetches nothing beyond what those three already require. */
export type PersonalSummaryInput = {
  holdings: PortfolioHolding[];
  cashBalance: number;
  exchangeRates?: Record<string, number>;
  watchlistSymbols: string[];
};

/** How strongly an opportunity is currently supported by real data — a plain three-tier label, not an opaque score. */
export type OpportunityStrength = "strong" | "moderate" | "watch";

export type OpportunitySignal = "momentum" | "market-shift" | "diversification";

/**
 * "Senin İçin Fırsatlar" — never "buy this," always a signal + a
 * plain-language reason a real number already backs. Built purely from
 * `PortfolioIntelligence.topContributors` and `WatchlistIntelligence.positiveMovers`
 * (both already real, already computed) plus `ConcentrationInsight` entries
 * with `severity: "opportunity"` — no independent scoring model.
 */
export type PersonalOpportunity = {
  /** Null for a portfolio-wide opportunity (e.g. diversification) that isn't anchored to one symbol. */
  symbol: string | null;
  name: string | null;
  signal: OpportunitySignal;
  signalLabel: string;
  reason: string;
  changePercent: number | null;
  /** This holding's real share of total portfolio balance, 0-100 — null for watchlist/diversification opportunities, which aren't anchored to a held position. */
  weightPercent: number | null;
  strength: OpportunityStrength;
  source: "portfolio" | "watchlist" | "diversification";
};

export type PersonalOpportunitiesInput = PersonalSummaryInput;

/** "Portföyün İçin Gelecekte Neyi Düşünmelisin?" — surfaces, never predicts. Each row traces back to a real, already-computed number (cash %, concentration/risk observation, or a stress-scenario projection). */
export type ForwardConsiderationTopic = "exposure" | "cash" | "scenario";

export type ForwardConsiderationImpact = "Low" | "Medium" | "High";

export type ForwardConsideration = {
  topic: ForwardConsiderationTopic;
  title: string;
  impact: ForwardConsiderationImpact;
  description: string;
  /** Real 0-100 share this consideration is about (category exposure % or cash %) — null for `"scenario"` rows, which describe a hypothetical dollar/percent impact rather than a static share. */
  percent: number | null;
};

export type ForwardConsiderationsInput = PersonalSummaryInput;
