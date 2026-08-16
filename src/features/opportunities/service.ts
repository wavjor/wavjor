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
import { EVIDENCE_STALE_AFTER_HOURS } from "@/features/radar-engine/freshness";
import { isUsMarketSessionOpen, resolveCategory } from "@/lib/market-data";
import { getLiveMarketRegimeContext } from "@/features/market-regime/live";
import type { MarketRegimeClassification } from "@/features/market-regime/types";
import { applyRadarFusion } from "@/features/opportunities/fusion";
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

/**
 * Weekend / Market-Closed Opportunities Audit — `isStale` used to be a flat
 * `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS` (4h) bar applied identically to every
 * user regardless of asset class or session, so a US-equity-only book
 * legitimately produces zero new price-driven activity across an entire
 * closed weekend and STILL read as "Stale — no new activity detected
 * recently" — indistinguishable from a genuine scanner/provider outage.
 * That conflates EXPECTED_MARKET_CLOSED with UNEXPECTED_DATA_STALE.
 *
 * Fix: `isStale` now asks two extra, already-tuned questions before
 * flagging a genuine problem:
 *   1. Is there any LIVE crypto activity in the active set? Crypto trades
 *      24/7 (`always-on-status/market-session.ts`'s own model) — its
 *      presence is real, live proof the pipeline is still producing fresh
 *      evidence, so equity closure can never be the explanation when
 *      crypto itself is also this old.
 *   2. Is the US equity market open right now? If it's closed (evening,
 *      weekend, or holiday-shaped — same honest gap `isUsMarketSessionOpen`
 *      already carries) and nothing 24/7 contradicts it, the age is
 *      expected, not broken.
 * Capped at `EVIDENCE_STALE_AFTER_HOURS` (72h — the SAME bar Radar's own
 * situation-level freshness already uses, reused rather than inventing a
 * third number): a gap that outlives a long weekend stops being
 * explainable by ordinary closure and becomes genuinely stale again,
 * matching "a scanner that hasn't run since Friday is broken."
 */
function buildScanStatus(allRecords: RadarSituationRecord[], now: string): OpportunitiesScanStatus {
  const scannedSymbols = new Set(
    allRecords.map((record) => record.primarySymbol).filter((symbol): symbol is string => symbol !== null),
  );
  const activeRecords = allRecords.filter(isActiveQualifyingSituation);
  const activeCount = activeRecords.length;
  const lastScannedAt = allRecords.reduce<string | null>((latest, record) => {
    if (latest === null || record.lastObservedAt > latest) return record.lastObservedAt;
    return latest;
  }, null);

  const ageHours =
    lastScannedAt === null ? null : (new Date(now).getTime() - new Date(lastScannedAt).getTime()) / (60 * 60 * 1000);
  const exceedsQuoteAgeBar = ageHours !== null && ageHours > CHEAP_WATCH_MAX_QUOTE_AGE_HOURS;
  const exceedsEvidenceStaleBar = ageHours !== null && ageHours > EVIDENCE_STALE_AFTER_HOURS;

  const hasLiveCryptoActivity = activeRecords.some(
    (record) => record.primarySymbol !== null && resolveCategory(record.primarySymbol) === "crypto",
  );
  const usEquityMarketOpen = isUsMarketSessionOpen(new Date(now));
  const isExpectedMarketClosed =
    exceedsQuoteAgeBar && !exceedsEvidenceStaleBar && !usEquityMarketOpen && !hasLiveCryptoActivity;

  const isStale = exceedsQuoteAgeBar && !isExpectedMarketClosed;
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

/** Shared `OpportunityItem` construction — used both for the ranked page and for Radar Fusion's featured-symbol lookup, which is deliberately NOT `queryDiscoveryFeed`-ranked (see the fusion call site). */
function buildOpportunityItem(
  record: RadarSituationRecord,
  humanActionContext: HumanActionWiringContext | undefined,
  snapshotsBySymbol: Map<string, DecisionSnapshot> | undefined,
  regime: MarketRegimeClassification | null,
  ranked?: { globalRank: number | null; globalScore: number | null; personalRank: number | null; personalScore: number | null },
): OpportunityItem {
  return {
    situation: record,
    globalRank: ranked?.globalRank ?? null,
    globalScore: ranked?.globalScore ?? record.decisionGuidance?.setupQuality.score ?? null,
    personalRank: ranked?.personalRank ?? null,
    personalScore: ranked?.personalScore ?? record.decisionGuidance?.actionConfidence.score ?? null,
    presentation: buildRadarIntelligencePresentation(record, humanActionContextFor(record, humanActionContext, snapshotsBySymbol), undefined, regime),
    tier: classifyPresentationTier(record),
    fusedSignalCount: 1,
    supportingSignals: [],
    cautionSignals: [],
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

    // Wavjor Radar Expansion — one shared, cached regime read per request
    // (never per-item); a fetch failure degrades to `null` (REGIME_UNKNOWN
    // downstream), never blocking the rest of the feed.
    const regime: MarketRegimeClassification | null = await getLiveMarketRegimeContext(now).catch(() => null);

    // Featured is always selected over the FULL active set, independent of
    // the caller's scope/filter — see `selectFeatured`'s own doc comment.
    const featuredRecord = selectFeatured(activeRecords);
    // Radar Fusion — Featured is always computed over the FULL active set
    // (see `selectFeatured`'s own doc comment), so its own fusion pass looks
    // at every other active situation sharing its symbol, not just the
    // current page.
    const featured: OpportunityItem | null = featuredRecord
      ? applyRadarFusion([
          buildOpportunityItem(featuredRecord, humanActionContext, snapshotsBySymbol, regime),
          ...activeRecords
            .filter(
              (record) =>
                record.radarSituationId !== featuredRecord.radarSituationId &&
                record.primarySymbol !== null &&
                record.primarySymbol === featuredRecord.primarySymbol,
            )
            .map((record) => buildOpportunityItem(record, humanActionContext, snapshotsBySymbol, regime)),
        ])[0]
      : null;

    // Opportunities Quality/UX V1 — a Featured item is only excluded from
    // the regular feed when it will actually be rendered as Featured (no
    // scope/filter narrowing the view away from it). Excluding it
    // unconditionally would silently drop a real match from a filtered
    // view where Featured itself never renders — see `hasActiveScopeOrFilter`'s
    // own doc comment. Excluding it here (before ranking/pagination) rather
    // than post-filtering the returned page means every page of a
    // multi-page unfiltered feed stays featured-free, not just the first.
    //
    // Radar Fusion — a record Featured's own fusion pass already folded in
    // as a supporting/caution signal must be excluded here too, exactly
    // like Featured itself, or it would render TWICE: once absorbed into
    // Featured, once again as its own separate card.
    const featuredAbsorbedIds = featured
      ? new Set([
          featured.situation.radarSituationId,
          ...featured.supportingSignals.map((s) => s.radarSituationId),
          ...featured.cautionSignals.map((s) => s.radarSituationId),
        ])
      : null;
    const feedRecords =
      featuredAbsorbedIds && !hasActiveScopeOrFilter(query)
        ? activeRecords.filter((record) => !featuredAbsorbedIds.has(record.radarSituationId))
        : activeRecords;

    const discoveryQuery: DiscoveryFeedQuery = {
      sort: query.sort,
      filter: toFilter(query.scope ?? "ALL", query.filter ?? {}),
      cursor: query.cursor,
      limit: query.limit,
    };
    const page = queryDiscoveryFeed(feedRecords, discoveryQuery);

    // Radar Fusion — applied AFTER the feed's own ranking/filter/pagination
    // (so those stay exactly as before, no regression risk), over this
    // page's own items only: a same-symbol duplicate landing on a LATER
    // page would not be fused with this one — an accepted, documented
    // limitation (see the final report) rather than a reason to touch
    // ranking/pagination itself.
    const items: OpportunityItem[] = applyRadarFusion(
      page.items.map((entry) => ({
        ...entry,
        presentation: buildRadarIntelligencePresentation(entry.situation, humanActionContextFor(entry.situation, humanActionContext, snapshotsBySymbol), undefined, regime),
        tier: classifyPresentationTier(entry.situation),
        fusedSignalCount: 1,
        supportingSignals: [] as OpportunityItem["supportingSignals"],
        cautionSignals: [] as OpportunityItem["cautionSignals"],
      })),
    );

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
