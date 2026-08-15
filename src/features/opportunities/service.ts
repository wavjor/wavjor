import "server-only";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { getRadarRepository } from "@/features/radar-engine/persistence";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { queryDiscoveryFeed } from "@/features/discovery-feed/query";
import type { DiscoveryFeedFilter, DiscoveryFeedQuery } from "@/features/discovery-feed/types";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";
import { CHEAP_WATCH_MAX_QUOTE_AGE_HOURS } from "@/features/background-orchestration/cheap-watch";
import {
  SCOPE_RELEVANCE_CLASSES,
  type OpportunitiesFeedResult,
  type OpportunitiesScanStatus,
  type OpportunityItem,
  type OpportunityScope,
  type OpportunitySort,
  type PresentationTier,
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

/**
 * Opportunities Quality/UX V1 — reuses the SAME `SetupQualityBand` boundary
 * `selectFeatured()` already gates on (`HIGH_QUALITY`/`EXCEPTIONAL`, i.e.
 * score >= 50 per `setup-quality.ts`'s own `bandForScore`), just without
 * `selectFeatured`'s additional freshness/simulated/single-winner
 * constraints — a PRIMARY-tier item is "strong enough to belong alongside
 * the best," not necessarily strong enough to BE the one Featured card.
 * Purely a presentation split: an `EARLY_SIGNAL` item is exactly as
 * qualified, exactly as accessible, and exactly as real as a `PRIMARY` one.
 */
export function classifyPresentationTier(record: RadarSituationRecord): PresentationTier {
  const band = record.decisionGuidance?.setupQuality.band;
  return band === "HIGH_QUALITY" || band === "EXCEPTIONAL" ? "PRIMARY" : "EARLY_SIGNAL";
}

/** `true` when the caller's scope/filter selection means the Featured card (always computed over the FULL unfiltered active set) would not be the honest "best of what's currently shown" — in that case Featured is not rendered at all (see `OpportunitiesFeed`'s `showFeatured`), so its record must NOT be excluded from an already-narrowed result set. */
function hasActiveScopeOrFilter(query: OpportunitiesQuery): boolean {
  const scope = query.scope ?? "ALL";
  const filter = query.filter ?? {};
  return (
    scope !== "ALL" ||
    Boolean(filter.thesisState) ||
    Boolean(filter.action) ||
    Boolean(filter.riskAlignment) ||
    Boolean(filter.setupQualityBand)
  );
}

function isActiveQualifyingSituation(record: RadarSituationRecord): boolean {
  if (record.lifecycle === "RESOLVED" || record.lifecycle === "INVALIDATED") return false;
  if (record.isSimulated || !isEvidentiaryProvenance(record.provenance)) return false;
  if (record.thesis && (record.thesis.state === "INVALIDATED" || record.thesis.state === "RESOLVED")) {
    return false;
  }
  return true;
}

function buildScanStatus(allRecords: RadarSituationRecord[], now: string): OpportunitiesScanStatus {
  const scannedSymbols = new Set(
    allRecords.map((record) => record.primarySymbol).filter((symbol): symbol is string => symbol !== null),
  );
  const activeCount = allRecords.filter(isActiveQualifyingSituation).length;
  const lastScannedAt = allRecords.reduce<string | null>((latest, record) => {
    if (latest === null || record.lastObservedAt > latest) return record.lastObservedAt;
    return latest;
  }, null);
  const isStale =
    lastScannedAt !== null &&
    new Date(now).getTime() - new Date(lastScannedAt).getTime() > CHEAP_WATCH_MAX_QUOTE_AGE_HOURS * 60 * 60 * 1000;
  return { scannedCount: scannedSymbols.size, activeCount, lastScannedAt, isStale };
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

/** Action-First UX V1 — same wiring pattern as `background-intelligence/service.ts`'s own helper; see that file's doc comment on why `assetExcluded` is conservatively `false` here. */
function humanActionContextFor(
  record: RadarSituationRecord,
  context: HumanActionWiringContext | undefined,
  snapshotsBySymbol: Map<string, DecisionSnapshot> | undefined,
) {
  if (!context) return undefined;
  const symbol = record.primarySymbol;
  const base = symbol ? context.positionsBySymbol.get(symbol) : undefined;
  const position = base
    ? { ...base, portfolioWeightPercent: record.personalRelevance?.portfolioWeightPercent ?? base.portfolioWeightPercent }
    : null;
  return {
    now: new Date().toISOString(),
    personal: {
      decisionProfile: context.decisionProfile,
      hasDeployableCapital: context.hasDeployableCapital,
      deployableCapitalContext: context.deployableCapitalContext,
      assetExcluded: false,
    },
    position,
    // Production Decision Consistency Fix Phase 17 — Opportunities cards now
    // prefer the canonical, symbol-scoped DecisionSnapshot for their action
    // (same resolver Dashboard/Radar/Drawer all use) instead of always
    // recomputing fresh with no hysteresis — the root cause of an owned
    // position showing WAIT here while Dashboard showed CONSIDER_SELLING.
    latestSnapshot: symbol ? (snapshotsBySymbol?.get(symbol) ?? null) : null,
  };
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
  humanActionContext?: HumanActionWiringContext,
  snapshotsBySymbol?: Map<string, DecisionSnapshot>,
  now: string = new Date().toISOString(),
): Promise<OpportunitiesFeedResult> {
  try {
    const radarRepository = repositories?.radarRepository ?? (await getRadarRepository());
    const allRecords = await radarRepository.listSituations(userId);
    const activeRecords = allRecords.filter(isActiveQualifyingSituation);

    // Featured is always selected over the FULL active set, independent of
    // the caller's scope/filter — see `selectFeatured`'s own doc comment.
    const featuredRecord = selectFeatured(activeRecords);
    const featured: OpportunityItem | null = featuredRecord
      ? {
          situation: featuredRecord,
          globalRank: null,
          globalScore: featuredRecord.decisionGuidance?.setupQuality.score ?? null,
          personalRank: null,
          personalScore: featuredRecord.decisionGuidance?.actionConfidence.score ?? null,
          presentation: buildRadarIntelligencePresentation(featuredRecord, humanActionContextFor(featuredRecord, humanActionContext, snapshotsBySymbol)),
          tier: classifyPresentationTier(featuredRecord),
        }
      : null;

    // Opportunities Quality/UX V1 — a Featured item is only excluded from
    // the regular feed when it will actually be rendered as Featured (no
    // scope/filter narrowing the view away from it). Excluding it
    // unconditionally would silently drop a real match from a filtered
    // view where Featured itself never renders — see `hasActiveScopeOrFilter`'s
    // own doc comment. Excluding it here (before ranking/pagination) rather
    // than post-filtering the returned page means every page of a
    // multi-page unfiltered feed stays featured-free, not just the first.
    const feedRecords =
      featuredRecord && !hasActiveScopeOrFilter(query)
        ? activeRecords.filter((record) => record.radarSituationId !== featuredRecord.radarSituationId)
        : activeRecords;

    const discoveryQuery: DiscoveryFeedQuery = {
      sort: query.sort,
      filter: toFilter(query.scope ?? "ALL", query.filter ?? {}),
      cursor: query.cursor,
      limit: query.limit,
    };
    const page = queryDiscoveryFeed(feedRecords, discoveryQuery);

    const items: OpportunityItem[] = page.items.map((entry) => ({
      ...entry,
      presentation: buildRadarIntelligencePresentation(entry.situation, humanActionContextFor(entry.situation, humanActionContext, snapshotsBySymbol)),
      tier: classifyPresentationTier(entry.situation),
    }));

    return {
      status: "OK",
      items,
      nextCursor: page.nextCursor,
      totalMatching: page.totalMatching,
      featured,
      scanStatus: buildScanStatus(allRecords, now),
    };
  } catch (error) {
    console.error(
      "[opportunities/service] getOpportunitiesFeedForUser() failed — degrading to unavailable, never fabricating state",
      error,
    );
    return { status: "UNAVAILABLE" };
  }
}
