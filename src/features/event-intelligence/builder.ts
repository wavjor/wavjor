import { normalizeNewsItems } from "@/features/event-intelligence/normalizer";
import {
  resolveArticleEntities,
  type KnownAsset,
} from "@/features/event-intelligence/entity-resolution";
import { classifyHeadline } from "@/features/event-intelligence/taxonomy";
import {
  clusterArticles,
  titleFingerprint,
  type ClassifiedArticle,
  type EventCluster,
} from "@/features/event-intelligence/dedup";
import { estimateEventMateriality } from "@/features/event-intelligence/materiality";
import type {
  FinancialEvent,
  FinancialEventNovelty,
  FinancialEventRelevance,
} from "@/features/event-intelligence/types";
import type { NewsItem } from "@/lib/news-data";

/**
 * Phase 5D Financial Event Builder — the ONE place `FinancialEvent`s are
 * produced. Pure and deterministic over already-fetched `NewsItem`s (never
 * fetches a provider itself — the Fact Builder fetches once and hands the
 * batch here), mirroring `market-intelligence/builder.ts` /
 * `company-intelligence/builder.ts`'s "fetch once → build once → all
 * evaluators share" contract. No AI is involved anywhere in this pipeline.
 *
 * Pipeline: normalize → resolve entities → classify → cluster → build one
 * event per cluster (materiality, novelty, provenance, relevance).
 */

export type BuildFinancialEventsInput = {
  /** The already-fetched batch — both live and mock-fallback items are accepted; provenance is preserved per event and never mixed within one (see `dedup.ts`). */
  newsItems: NewsItem[];
  /** The known-asset universe for entity resolution — portfolio holdings (with real names) + watchlist symbols. */
  knownAssets: KnownAsset[];
  /** Personalization inputs — used ONLY for the separate `relevance` block, never for `eventType`/`direction`/`materiality`. */
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  /** The batch's one shared clock (`IntelligenceFacts.generatedAt`) — becomes every event's `detectedAt`. */
  observedAt: string;
};

/** Situations first published within this window of observation are `NEW`; older or undatable ones are honestly `UNKNOWN` (no durable event history exists in V1 to tell an update from a first sighting). */
export const NOVELTY_NEW_WINDOW_MS = 48 * 3_600_000;

function resolveNovelty(publishedAt: string | null, observedAtMs: number): FinancialEventNovelty {
  if (!publishedAt) return "UNKNOWN";
  const publishedMs = Date.parse(publishedAt);
  if (!Number.isFinite(publishedMs)) return "UNKNOWN";
  return observedAtMs - publishedMs <= NOVELTY_NEW_WINDOW_MS ? "NEW" : "UNKNOWN";
}

function buildRelevance(
  affectedAssets: string[],
  portfolioSymbols: Set<string>,
  watchlistSymbols: Set<string>,
): FinancialEventRelevance {
  const heldAffectedSymbols = affectedAssets.filter((symbol) => portfolioSymbols.has(symbol));
  const watchedAffectedSymbols = affectedAssets.filter((symbol) => watchlistSymbols.has(symbol));
  return {
    affectsHolding: heldAffectedSymbols.length > 0,
    affectsWatchlist: watchedAffectedSymbols.length > 0,
    heldAffectedSymbols,
    watchedAffectedSymbols,
  };
}

/** Same calendar-date truncation `market-intelligence/builder.ts` uses for id stability. */
function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

function buildEventFromCluster(
  cluster: EventCluster,
  input: {
    observedAt: string;
    observedAtMs: number;
    portfolioSymbols: Set<string>;
    watchlistSymbols: Set<string>;
  },
): FinancialEvent {
  const canonical = cluster.articles[0];
  const { classification } = canonical;

  const affectedAssets = Array.from(
    new Set(cluster.articles.flatMap((item) => item.resolution.affectedAssets)),
  ).sort();
  const sourceArticleIds = Array.from(
    new Set(cluster.articles.map((item) => item.article.articleId)),
  ).sort();
  const sourceFamilies = Array.from(
    new Set(cluster.articles.map((item) => item.article.sourceFamily)),
  ).sort();

  const publishedTimes = cluster.articles
    .map((item) => item.article.publishedAt)
    .filter((value): value is string => value !== null)
    .sort();
  const publishedAt = publishedTimes[0] ?? null;

  const isSimulated = cluster.articles.some((item) => item.article.isSimulated);

  const materiality = estimateEventMateriality({
    eventType: classification.eventType,
    sourceCount: sourceArticleIds.length,
    classificationConfidence: classification.confidence,
  });

  const primarySymbol = canonical.resolution.primaryEntity?.symbol ?? "na";
  const id = [
    "fev",
    primarySymbol.toLowerCase(),
    classification.eventType.toLowerCase(),
    dayKey(publishedAt ?? input.observedAt),
    titleFingerprint(canonical.article.title),
  ].join(":");

  return {
    id,
    eventType: classification.eventType,
    canonicalTitle: canonical.article.title,
    primaryEntity: canonical.resolution.primaryEntity,
    affectedAssets,
    sourceArticleIds,
    sourceCount: sourceArticleIds.length,
    sourceFamilies,
    publishedAt,
    effectiveAt: publishedAt,
    detectedAt: input.observedAt,
    direction: classification.direction,
    materiality: materiality.materiality,
    materialityReasons: materiality.reasons,
    timeHorizon: "UNKNOWN",
    confidence: classification.confidence,
    classificationRuleIds: classification.matchedRuleIds,
    novelty: resolveNovelty(publishedAt, input.observedAtMs),
    isSimulated,
    provenance: isSimulated ? "MOCK" : "LIVE",
    relevance: buildRelevance(affectedAssets, input.portfolioSymbols, input.watchlistSymbols),
    contentLevel: canonical.article.contentLevel,
  };
}

export function buildFinancialEvents(input: BuildFinancialEventsInput): FinancialEvent[] {
  const parsedObservedAt = Date.parse(input.observedAt);
  // Defensive: an unparseable clock degrades to "now" rather than producing
  // Invalid Date timestamps downstream.
  const observedAtMs = Number.isFinite(parsedObservedAt) ? parsedObservedAt : Date.now();
  const now = new Date(observedAtMs);

  const normalized = normalizeNewsItems(input.newsItems, now);
  const classified: ClassifiedArticle[] = normalized.map((article) => ({
    article,
    resolution: resolveArticleEntities(article, input.knownAssets),
    classification: classifyHeadline(article.title, article.summary),
  }));

  const clusters = clusterArticles(classified, input.observedAt);
  const portfolioSymbols = new Set(
    input.portfolioSymbols.map((symbol) => symbol.trim().toUpperCase()),
  );
  const watchlistSymbols = new Set(
    input.watchlistSymbols.map((symbol) => symbol.trim().toUpperCase()),
  );

  const events = clusters.map((cluster) =>
    buildEventFromCluster(cluster, {
      observedAt: input.observedAt,
      observedAtMs,
      portfolioSymbols,
      watchlistSymbols,
    }),
  );

  // Deterministic output order: most-corroborated first, then newest, then
  // id — a stable, inspectable ordering, never a runtime heuristic.
  return events.sort((a, b) => {
    if (a.sourceCount !== b.sourceCount) return b.sourceCount - a.sourceCount;
    const timeA = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const timeB = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    if (timeA !== timeB) return timeB - timeA;
    return a.id.localeCompare(b.id);
  });
}

// Re-exported so the Fact Builder (and tests) can build the known-asset
// universe against the exact type this module consumes.
export type { KnownAsset };
