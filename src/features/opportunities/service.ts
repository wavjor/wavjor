import "server-only";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { getRadarRepository } from "@/features/radar-engine/persistence";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { queryDiscoveryFeed } from "@/features/discovery-feed/query";
import type { DiscoveryFeedFilter, DiscoveryFeedQuery } from "@/features/discovery-feed/types";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import {
  SCOPE_RELEVANCE_CLASSES,
  type OpportunitiesFeedResult,
  type OpportunitiesScanStatus,
  type OpportunityItem,
  type OpportunityScope,
  type OpportunitySort,
} from "@/features/opportunities/types";

/**
 * Opportunities Page V1 — a pure QUERY/PRESENTATION composition over
 * already-persisted, already-computed intelligence:
 *
 *   radarRepository.listSituations(userId)  [1 read, already exists]
 *     -> isActiveQualifyingSituation()      [reuses the exact fail-closed
 *                                             rule background-intelligence's
 *                                             classifyRadarAttention() and
 *                                             the Dashboard's cross-engine
 *                                             dedup both already established]
 *     -> queryDiscoveryFeed()               [Phase 8's own ranking/filter/
 *                                             sort/cursor engine, already
 *                                             built, previously unused]
 *     -> buildRadarIntelligencePresentation() [same mapper Dashboard Radar/
 *                                               While You Were Away/Watching
 *                                               already use]
 *
 * No Global Scanner run, no FMP/news/OpenAI call, no Cause Attribution or
 * Radar recomputation — this module imports none of those. `actions.ts` is
 * the only intended caller, and it is the one place that resolves the real
 * session + rollout flag before this function ever runs.
 */

function isActiveQualifyingSituation(record: RadarSituationRecord): boolean {
  if (record.lifecycle === "RESOLVED" || record.lifecycle === "INVALIDATED") return false;
  if (record.isSimulated || !isEvidentiaryProvenance(record.provenance)) return false;
  if (record.thesis && (record.thesis.state === "INVALIDATED" || record.thesis.state === "RESOLVED")) {
    return false;
  }
  return true;
}

function buildScanStatus(allRecords: RadarSituationRecord[]): OpportunitiesScanStatus {
  const scannedSymbols = new Set(
    allRecords.map((record) => record.primarySymbol).filter((symbol): symbol is string => symbol !== null),
  );
  const activeCount = allRecords.filter(isActiveQualifyingSituation).length;
  const lastScannedAt = allRecords.reduce<string | null>((latest, record) => {
    if (latest === null || record.lastObservedAt > latest) return record.lastObservedAt;
    return latest;
  }, null);
  return { scannedCount: scannedSymbols.size, activeCount, lastScannedAt };
}

/**
 * Phase 9's quality gate — deliberately independent of the caller's own
 * filter/sort choice (always computed over the full active set) and
 * deliberately strict: a `HIGH_QUALITY`/`EXCEPTIONAL` Setup Quality band,
 * `FRESH` evidence, and non-simulated. A page with no candidate this strong
 * simply has no Featured slot — never a forced/downgraded placement (Phase
 * 27's "no exaggerated badge treatment" applies here first).
 */
function selectFeatured(activeRecords: RadarSituationRecord[]): RadarSituationRecord | null {
  const qualifying = activeRecords.filter(
    (record) =>
      !record.isSimulated &&
      record.freshness === "FRESH" &&
      (record.decisionGuidance?.setupQuality.band === "HIGH_QUALITY" ||
        record.decisionGuidance?.setupQuality.band === "EXCEPTIONAL"),
  );
  if (qualifying.length === 0) return null;

  return [...qualifying].sort((a, b) => {
    const scoreDiff =
      (b.decisionGuidance?.setupQuality.score ?? 0) - (a.decisionGuidance?.setupQuality.score ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return a.radarSituationId.localeCompare(b.radarSituationId);
  })[0];
}

function toFilter(scope: OpportunityScope, extra: DiscoveryFeedFilter): DiscoveryFeedFilter {
  if (scope === "ALL") return extra;
  return { ...extra, relevanceClass: SCOPE_RELEVANCE_CLASSES[scope] };
}

export type OpportunitiesQuery = {
  scope?: OpportunityScope;
  sort?: OpportunitySort;
  filter?: DiscoveryFeedFilter;
  cursor?: string | null;
  limit?: number;
};

export async function getOpportunitiesFeedForUser(
  userId: string,
  query: OpportunitiesQuery = {},
  repositories?: { radarRepository: RadarRepository },
): Promise<OpportunitiesFeedResult> {
  try {
    const radarRepository = repositories?.radarRepository ?? (await getRadarRepository());
    const allRecords = await radarRepository.listSituations(userId);
    const activeRecords = allRecords.filter(isActiveQualifyingSituation);

    const discoveryQuery: DiscoveryFeedQuery = {
      sort: query.sort,
      filter: toFilter(query.scope ?? "ALL", query.filter ?? {}),
      cursor: query.cursor,
      limit: query.limit,
    };
    const page = queryDiscoveryFeed(activeRecords, discoveryQuery);

    const items: OpportunityItem[] = page.items.map((entry) => ({
      ...entry,
      presentation: buildRadarIntelligencePresentation(entry.situation),
    }));

    const featuredRecord = selectFeatured(activeRecords);
    const featured: OpportunityItem | null = featuredRecord
      ? {
          situation: featuredRecord,
          globalRank: null,
          globalScore: featuredRecord.decisionGuidance?.setupQuality.score ?? null,
          personalRank: null,
          personalScore: featuredRecord.decisionGuidance?.actionConfidence.score ?? null,
          presentation: buildRadarIntelligencePresentation(featuredRecord),
        }
      : null;

    return {
      status: "OK",
      items,
      nextCursor: page.nextCursor,
      totalMatching: page.totalMatching,
      featured,
      scanStatus: buildScanStatus(allRecords),
    };
  } catch (error) {
    console.error(
      "[opportunities/service] getOpportunitiesFeedForUser() failed — degrading to unavailable, never fabricating state",
      error,
    );
    return { status: "UNAVAILABLE" };
  }
}
