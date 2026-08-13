import { computeGlobalRanking, computePersonalRanking } from "@/features/discovery-feed/ranking";
import {
  DISCOVERY_FEED_DEFAULT_LIMIT,
  DISCOVERY_FEED_MAX_LIMIT,
  type DiscoveryFeedFilter,
  type DiscoveryFeedPage,
  type DiscoveryFeedQuery,
  type RankedSituation,
} from "@/features/discovery-feed/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Market Intelligence V2 Phase 8 — the Discovery Feed query layer. Pure,
 * zero I/O: ranking is always computed over the FULL input set first (Top-N
 * is presentation-only, per the phase spec — filtering/pagination never
 * change what's globally/personally ranked #1), then filtered, sorted, and
 * paginated. No per-category quota anywhere in this file — the same
 * `limit` cap applies uniformly regardless of `situationType`/
 * `relevanceClass` mix.
 */

function matchesFilter(situation: RadarSituationRecord, filter: DiscoveryFeedFilter): boolean {
  if (filter.situationType && situation.situationType !== filter.situationType) return false;
  if (filter.thesisState && situation.thesis?.state !== filter.thesisState) return false;
  if (filter.action && situation.decisionGuidance?.action !== filter.action) return false;
  if (filter.relevanceClass) {
    const allowed = Array.isArray(filter.relevanceClass)
      ? filter.relevanceClass
      : [filter.relevanceClass];
    const actual = situation.personalRelevance?.relevanceClass;
    if (!actual || !allowed.includes(actual)) return false;
  }
  if (filter.riskAlignment && situation.personalRelevance?.riskAlignment !== filter.riskAlignment) {
    return false;
  }
  if (
    filter.setupQualityBand &&
    situation.decisionGuidance?.setupQuality.band !== filter.setupQualityBand
  ) {
    return false;
  }
  return true;
}

/** Higher score first; unranked (`null`, or no Decision Guidance at all) always sorts last — never silently dropped. */
function compareByScore(
  a: RankedSituation,
  b: RankedSituation,
  useScore: "globalScore" | "personalScore",
): number {
  const scoreA = a[useScore];
  const scoreB = b[useScore];
  if (scoreA === null && scoreB === null) {
    return a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
  }
  if (scoreA === null) return 1;
  if (scoreB === null) return -1;
  return scoreB - scoreA || a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
}

/** Higher `thesis.confirmationScore` first (closest to confirmation) — reads the Thesis Lifecycle's own already-computed score verbatim; a situation with no thesis at all sorts last. */
function compareByConfirmation(a: RankedSituation, b: RankedSituation): number {
  const scoreA = a.situation.thesis?.confirmationScore ?? null;
  const scoreB = b.situation.thesis?.confirmationScore ?? null;
  if (scoreA === null && scoreB === null) {
    return a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
  }
  if (scoreA === null) return 1;
  if (scoreB === null) return -1;
  return scoreB - scoreA || a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
}

/** Opaque token — callers must never parse this themselves; only round-trip it back into the next `DiscoveryFeedQuery.cursor`. Currently just the last item's stable id, but treated as opaque so the encoding can change without breaking callers. */
export function encodeCursor(radarSituationId: string): string {
  return radarSituationId;
}

function decodeCursor(cursor: string): string {
  return cursor;
}

/** Lower rank number first; unranked (`null`) always sorts last within its tier — never silently dropped. */
function compareByRank(
  a: RankedSituation,
  b: RankedSituation,
  useRank: "globalRank" | "personalRank",
): number {
  const rankA = a[useRank];
  const rankB = b[useRank];
  if (rankA === null && rankB === null) {
    return a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
  }
  if (rankA === null) return 1;
  if (rankB === null) return -1;
  return rankA - rankB;
}

export function queryDiscoveryFeed(
  records: RadarSituationRecord[],
  query: DiscoveryFeedQuery = {},
): DiscoveryFeedPage {
  const globalRanks = new Map(
    computeGlobalRanking(records).map((entry) => [entry.radarSituationId, entry]),
  );
  const personalRanks = new Map(
    computePersonalRanking(records).map((entry) => [entry.radarSituationId, entry]),
  );

  const ranked: RankedSituation[] = records.map((situation) => {
    const global = globalRanks.get(situation.radarSituationId);
    const personal = personalRanks.get(situation.radarSituationId);
    return {
      situation,
      globalRank: global?.globalRank ?? null,
      globalScore: global?.globalScore ?? null,
      personalRank: personal?.personalRank ?? null,
      personalScore: personal?.personalScore ?? null,
    };
  });

  const filtered = query.filter
    ? ranked.filter((entry) => matchesFilter(entry.situation, query.filter!))
    : ranked;

  const sort = query.sort ?? "RANKING";
  const sorted = [...filtered].sort((a, b) => {
    if (sort === "LATEST") {
      const byRecency = b.situation.updatedAt.localeCompare(a.situation.updatedAt);
      if (byRecency !== 0) return byRecency;
      return a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
    }
    if (sort === "SETUP_QUALITY") return compareByScore(a, b, "globalScore");
    if (sort === "ACTION_CONFIDENCE") return compareByScore(a, b, "personalScore");
    if (sort === "CONFIRMATION") return compareByConfirmation(a, b);
    // RANKING (default) — personal rank when available (this feed is being
    // read by/for a specific user's already-computed personalization);
    // falls back to global rank for records with no personal layer at all.
    const usePersonal = a.personalRank !== null || b.personalRank !== null;
    return compareByRank(a, b, usePersonal ? "personalRank" : "globalRank");
  });

  const totalMatching = sorted.length;
  const limit = Math.min(
    DISCOVERY_FEED_MAX_LIMIT,
    Math.max(1, query.limit ?? DISCOVERY_FEED_DEFAULT_LIMIT),
  );

  let startIndex = 0;
  if (query.cursor) {
    const afterId = decodeCursor(query.cursor);
    const cursorIndex = sorted.findIndex((entry) => entry.situation.radarSituationId === afterId);
    startIndex = cursorIndex === -1 ? 0 : cursorIndex + 1;
  }

  const page = sorted.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < sorted.length;
  const nextCursor =
    hasMore && page.length > 0
      ? encodeCursor(page[page.length - 1].situation.radarSituationId)
      : null;

  return { items: page, nextCursor, totalMatching };
}
