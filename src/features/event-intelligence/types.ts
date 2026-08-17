import type { SourceProvenanceStatus } from "@/features/research-engine/types";

/**
 * Phase 5D — the provider-neutral `FinancialEvent` contract, sibling to
 * `MarketFact` (5B) and `CompanyFact` (5C): same provenance-envelope
 * discipline, deliberately its own bounded family rather than one giant
 * universal object. A `FinancialEvent` represents a REAL financial
 * situation (one earnings report, one CEO departure), never an article —
 * multiple articles about the same situation collapse into ONE event with
 * `sourceCount > 1` (see `dedup.ts`).
 *
 * Everything here is deterministic: rule-based classification over
 * already-normalized `NewsItem` data (`taxonomy.ts`), never an AI call. AI
 * may later explain an event; it may never create one.
 *
 * News Content Intelligence V1 — `contentLevel` (below, on both
 * `NormalizedNewsArticle` and `FinancialEvent`) makes explicit whether
 * classification/materiality had real provider summary content to work
 * with or only a headline. Never claim richer analysis than the input
 * actually supported.
 */

/**
 * Honest content-provenance for one article. `PROVIDER_SUMMARY` — FMP's
 * `text` field, confirmed live as a genuine 250-700 char lede, not a full
 * article — is the richest content level this app can source without a new
 * paid provider (Wavjor News Content Intelligence V1). `FULL_ARTICLE` is
 * defined for a future provider upgrade; nothing in this codebase produces
 * it today. `HEADLINE_ONLY` when no summary was available for this
 * article; `FETCH_FAILED` is reserved for a future explicit content-fetch
 * stage (not applicable to the current provider-inline `text` field, which
 * either arrives with the article or doesn't).
 */
export type ContentLevel = "FULL_ARTICLE" | "PROVIDER_SUMMARY" | "HEADLINE_ONLY" | "FETCH_FAILED";

/**
 * V1 taxonomy. `OTHER` is part of the contract for a future rule family
 * that recognizes an event without a dedicated type; no V1 rule emits it —
 * an article no rule confidently matches becomes `UNCLASSIFIED` (honest
 * "we don't know what this is"), never a forced fit.
 */
export type FinancialEventType =
  | "EARNINGS"
  | "GUIDANCE"
  | "PRODUCT"
  | "REGULATION"
  | "LAWSUIT"
  | "MANAGEMENT"
  | "M_AND_A"
  | "ANALYST"
  | "SUPPLY_CHAIN"
  | "INSIDER"
  | "MACRO"
  | "GEOPOLITICAL"
  | "SECTOR"
  | "DIVIDEND"
  | "BUYBACK"
  | "SPLIT"
  | "OTHER"
  | "UNCLASSIFIED";

/** `UNKNOWN` is always preferred over false certainty — direction is only ever set when explicit wording supports it (see `taxonomy.ts`'s direction rules). Never an inferred price reaction, never investment advice. */
export type FinancialEventDirection = "POSITIVE" | "NEGATIVE" | "MIXED" | "UNKNOWN";

/** Reuses the Research Engine's confidence-tier vocabulary (`ResearchConfidenceTier`, minus `INSUFFICIENT` — an event that couldn't be supported at all simply isn't emitted). Materiality is event-truth, NEVER personal relevance — see `FinancialEventRelevance` below. */
export type FinancialEventMateriality = "HIGH" | "MODERATE" | "LOW";

/** How strongly the deterministic classification evidence supports `eventType`/`direction` — same tier vocabulary as materiality, derived only from which rules matched (see `taxonomy.ts`), never self-reported by a model. */
export type FinancialEventConfidence = "HIGH" | "MODERATE" | "LOW";

/**
 * V1 always emits `UNKNOWN`: a headline alone cannot honestly establish how
 * long a situation's impact lasts, and this contract never guesses. The
 * other values exist so a future phase with real horizon evidence can
 * populate them without a contract change.
 */
export type FinancialEventTimeHorizon = "IMMEDIATE" | "SHORT_TERM" | "LONG_TERM" | "UNKNOWN";

/**
 * Describes the event SITUATION's novelty, not whether an article is new.
 * V1 has no durable event history (Memory/Outcome persistence is explicitly
 * out of 5D scope), so only within-batch recency is knowable: `NEW` when
 * the situation's earliest known publication is recent, `UNKNOWN` when it
 * isn't or can't be dated. `UPDATE` is never emitted in V1 — recognizing a
 * recurring situation requires history that doesn't exist yet.
 */
export type FinancialEventNovelty = "NEW" | "UPDATE" | "UNKNOWN";

/**
 * The minimum normalized input `event-intelligence` accepts — built ONLY by
 * `normalizer.ts` from `lib/news-data.ts`'s `NewsItem` (the app-level news
 * contract). Raw provider payloads never enter this feature.
 */
export type NormalizedNewsArticle = {
  /** `NewsItem.id` — a real article URL for live items, a stable mock id for pool items. */
  articleId: string;
  title: string;
  /** Publisher family ("Reuters", "CNBC", ...) as the news layer reports it. */
  sourceFamily: string;
  /** Kept for internal reference identity only — `null` when the item carried the `#` placeholder (mock pool). Never surfaced as a real reference when null. */
  url: string | null;
  /** Provider-supplied symbols, uppercased — entity resolution priority 1. */
  symbols: string[];
  /** Approximate ISO timestamp parsed from the news layer's pre-formatted relative string ("3 hr ago") — `null` when unparseable, never a guessed date. */
  publishedAt: string | null;
  /** Fail-closed: `true` unless the item explicitly carried `isMock: false` AND a real (non-placeholder) URL — same rule as the Research news connector's `provenanceForNewsItem()`. */
  isSimulated: boolean;
  /** `NewsItem.summary` verbatim — FMP's real lede/summary text when the provider returned one, `null` otherwise. Never fabricated. */
  summary: string | null;
  /** Derived from `summary`'s presence — `PROVIDER_SUMMARY` when non-null, `HEADLINE_ONLY` otherwise. A mock-pool item is always `HEADLINE_ONLY` (mocks never carry a summary). */
  contentLevel: ContentLevel;
};

export type FinancialEventEntity = {
  symbol: string;
  /** Real name where known (portfolio holding name, known-asset mapping) — `null` otherwise, never a guessed company name. */
  name: string | null;
};

/**
 * Personalization metadata, deliberately a SEPARATE object from the event's
 * truth fields: whether this user holds/watches an affected asset changes
 * how personally relevant the event is, never what the event IS —
 * `eventType`/`direction`/`materiality` are computed with zero knowledge of
 * this block (see `materiality.ts`, which takes no personal input at all).
 */
export type FinancialEventRelevance = {
  affectsHolding: boolean;
  affectsWatchlist: boolean;
  /** The affected assets this user actually holds / watches — subsets of `affectedAssets`, sorted. */
  heldAffectedSymbols: string[];
  watchedAffectedSymbols: string[];
};

export type FinancialEvent = {
  /** Deterministic and stable: same situation (primary entity + event type + publication day + canonical headline) always produces the same id — the identity a future Unified Insight phase can dedupe on cross-engine. */
  id: string;
  eventType: FinancialEventType;
  /** The earliest source article's headline — always real source text, never generated prose. */
  canonicalTitle: string;
  /** `null` when entity resolution could not safely identify one — an honest unresolved state, never a fuzzy guess. */
  primaryEntity: FinancialEventEntity | null;
  /** Uppercase symbols, sorted, deduped — every asset the underlying articles clearly tie to this situation. */
  affectedAssets: string[];
  /** Every underlying `NormalizedNewsArticle.articleId`, sorted — full provenance back to the article layer. */
  sourceArticleIds: string[];
  sourceCount: number;
  /** Unique publisher families across the source articles, sorted. */
  sourceFamilies: string[];
  /** Earliest known publication time across source articles — `null` when no article's relative timestamp parsed. */
  publishedAt: string | null;
  /** When the situation takes/took effect. V1 has no separate effective-date evidence, so this always equals `publishedAt` — its own field so a future phase with real effective dates can diverge without a contract change. */
  effectiveAt: string | null;
  /** When this batch observed the event — the Fact Builder's one `generatedAt` clock per request. */
  detectedAt: string;
  direction: FinancialEventDirection;
  materiality: FinancialEventMateriality;
  /** Which deterministic materiality rules fired (`materiality.ts`) — inspectability, never an opaque score. */
  materialityReasons: string[];
  timeHorizon: FinancialEventTimeHorizon;
  confidence: FinancialEventConfidence;
  /** Which taxonomy rules matched (`taxonomy.ts` rule ids) — the full audit trail for `eventType`/`direction`. */
  classificationRuleIds: string[];
  novelty: FinancialEventNovelty;
  /** `true` whenever ANY underlying article is simulated — and clustering never mixes simulated and live articles into one event (see `dedup.ts`), so in practice this is uniform across a cluster. A simulated event can never present itself as a verified live situation. */
  isSimulated: boolean;
  /** Reuses the Research Engine's provenance vocabulary — `LIVE` for real-article events, `MOCK` for simulated ones. Same trust rule as `isEvidentiaryProvenance()`: only `LIVE` events may ever be treated as real evidence downstream. */
  provenance: SourceProvenanceStatus;
  relevance: FinancialEventRelevance;
  /** The content level of the CANONICAL article specifically — the one `classifyHeadline()` actually read to produce `eventType`/`direction`/`confidence` — never "richest across the cluster," which could overstate what classification actually used if a different, non-canonical clustered article happened to carry a summary. Tells a downstream consumer (Ask Wavjor, a future UI) whether "analyzed" here means real summary content was read or the event is headline-derived only. */
  contentLevel: ContentLevel;
};
