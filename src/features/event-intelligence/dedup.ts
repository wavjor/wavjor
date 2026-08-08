import { hashString } from "@/features/research-engine/hash";
import { normalizeTitle, type EventClassification } from "@/features/event-intelligence/taxonomy";
import type { EntityResolution } from "@/features/event-intelligence/entity-resolution";
import type { NormalizedNewsArticle } from "@/features/event-intelligence/types";

/**
 * Phase 5D — cross-article event clustering: multiple articles about ONE
 * real situation become ONE cluster (→ one `FinancialEvent` with
 * `sourceCount = N`), while genuinely different situations never merge.
 * Reuses the Research Engine's `hashString` (extracted for exactly this
 * kind of reuse) — the frozen Research dedup pipeline itself operates on
 * `EvidenceItem`s and is not touched.
 *
 * Conservative deterministic grouping key:
 *   - same resolved primary entity (unresolved articles group only by
 *     near-exact normalized-title identity — never merged on nothing);
 *   - same classified event type (AAPL earnings + AAPL lawsuit on the same
 *     day stay TWO events);
 *   - same provenance class (a simulated article NEVER clusters with a live
 *     one — a mock article must not inflate a live event's `sourceCount`);
 *   - publication-time proximity: a sweep groups articles within
 *     `CLUSTER_WINDOW_MS` of the cluster's earliest article.
 */

export type ClassifiedArticle = {
  article: NormalizedNewsArticle;
  resolution: EntityResolution;
  classification: EventClassification;
};

export type EventCluster = {
  /** Sorted: earliest publication first (undated last), `articleId` tie-break — `articles[0]` is the canonical article. */
  articles: ClassifiedArticle[];
};

/** 48 hours — one real situation's coverage window. Wide enough for follow-up coverage of one announcement, narrow enough that next quarter's earnings never merge with this quarter's. */
export const CLUSTER_WINDOW_MS = 48 * 3_600_000;

export function titleFingerprint(title: string): string {
  return hashString(normalizeTitle(title));
}

function articleTimeMs(item: ClassifiedArticle, fallbackMs: number): number {
  return item.article.publishedAt ? Date.parse(item.article.publishedAt) : fallbackMs;
}

function groupKey(item: ClassifiedArticle): string {
  const entityKey = item.resolution.primaryEntity
    ? `sym:${item.resolution.primaryEntity.symbol}`
    : `title:${titleFingerprint(item.article.title)}`;
  const provenanceKey = item.article.isSimulated ? "sim" : "live";
  return `${entityKey}|${item.classification.eventType}|${provenanceKey}`;
}

/**
 * `detectedAt` is the batch's one shared clock — used only as the assumed
 * time for an article whose relative timestamp didn't parse, so undated
 * articles still cluster with today's coverage of the same situation rather
 * than fragmenting into their own events.
 */
export function clusterArticles(articles: ClassifiedArticle[], detectedAt: string): EventCluster[] {
  const detectedAtMs = Date.parse(detectedAt);

  // Deterministic processing order: earliest first, articleId tie-break.
  const sorted = [...articles].sort((a, b) => {
    const timeA = articleTimeMs(a, detectedAtMs);
    const timeB = articleTimeMs(b, detectedAtMs);
    if (timeA !== timeB) return timeA - timeB;
    return a.article.articleId.localeCompare(b.article.articleId);
  });

  const clusters: EventCluster[] = [];
  const openClusterByKey = new Map<string, { cluster: EventCluster; startMs: number }>();

  for (const item of sorted) {
    const key = groupKey(item);
    const itemMs = articleTimeMs(item, detectedAtMs);
    const open = openClusterByKey.get(key);

    if (open && itemMs - open.startMs <= CLUSTER_WINDOW_MS) {
      open.cluster.articles.push(item);
      continue;
    }

    const cluster: EventCluster = { articles: [item] };
    clusters.push(cluster);
    openClusterByKey.set(key, { cluster, startMs: itemMs });
  }

  return clusters;
}
