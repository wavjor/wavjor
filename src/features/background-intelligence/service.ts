import "server-only";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { SignalRecord } from "@/features/signal-engine/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import { getSignalRepository } from "@/features/signal-engine/persistence";
import { getRadarRepository } from "@/features/radar-engine/persistence";
import {
  applyLastVisitWatermark,
  dedupeCrossEngineBySymbol,
  radarToBackgroundItem,
  signalToBackgroundItem,
} from "@/features/background-intelligence/presentation";
import { deriveBackgroundMonitoringStatus } from "@/features/background-intelligence/monitoring-status";
import {
  buildRadarIntelligencePresentation,
  type RadarIntelligencePresentation,
} from "@/features/background-intelligence/radar-intelligence-presentation";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { DecisionSnapshot, DecisionTransitionPresentation } from "@/features/decision-tracking/types";
import {
  EMPTY_BACKGROUND_INTELLIGENCE,
  UNAVAILABLE_BACKGROUND_INTELLIGENCE,
  type BackgroundIntelligenceAttentionClass,
  type BackgroundIntelligenceForDashboard,
  type BackgroundIntelligenceItem,
} from "@/features/background-intelligence/types";
import { getLiveMarketRegimeContext } from "@/features/market-regime/live";
import type { MarketRegimeClassification } from "@/features/market-regime/types";

/**
 * Phase 12 (Dashboard performance): this is a READ-ONLY path over
 * already-persisted `signal_states`/`radar_situations` rows. It never
 * triggers the Signal Engine, the Radar Engine, the Intelligence Engine,
 * the Research Engine, or an AI provider — only two bounded repository
 * reads (`listSignalStates`/`listSituations`, each hard-capped at 500 rows
 * by their own repositories). `actions.ts` is the only intended Dashboard
 * caller; `background-orchestration/persistence.ts`'s notification
 * materialization step is the other (see `getAllBackgroundIntelligenceItemsForUser`).
 */

export type BackgroundIntelligenceRepositories = {
  signalRepository: SignalRepository;
  radarRepository: RadarRepository;
};

const MAX_WHILE_YOU_WERE_AWAY = 3;
const MAX_WAVJOR_IS_WATCHING = 6;
/** Generous upstream bound — "Wavjor Radar" (`wavjor-radar-helpers.ts`) further selects/caps this down to at most 2 for actual Dashboard display, same "service.ts computes a bounded raw bucket, the presentation layer selects further" pattern as the other two buckets here. */
const MAX_RADAR_HIGHLIGHTS = 5;

const ATTENTION_RANK: Record<BackgroundIntelligenceAttentionClass, number> = {
  CRITICAL: 0,
  ATTENTION: 1,
  NOTABLE: 2,
  WATCHING: 3,
  BACKGROUND_ONLY: 4,
};

function sortByAttention(items: BackgroundIntelligenceItem[]): BackgroundIntelligenceItem[] {
  return [...items].sort((a, b) => {
    const rankDiff = ATTENTION_RANK[a.attentionClass] - ATTENTION_RANK[b.attentionClass];
    if (rankDiff !== 0) return rankDiff;
    return b.observedAt.localeCompare(a.observedAt);
  });
}

/**
 * Radar Intelligence Presentation V2 — builds the "why Wavjor thinks this"
 * detail ONLY for radar-origin items actually selected into a Dashboard
 * bucket (never all `radarRecords`, which can be far larger than what's
 * ever shown) — a pure, in-memory mapping over the SAME `radarRecords` this
 * function's caller already fetched, so this adds zero repository reads and
 * zero provider/AI calls.
 */
function buildRadarPresentationsFor(
  selectedItems: BackgroundIntelligenceItem[],
  radarRecords: RadarSituationRecord[],
  humanActionContext?: HumanActionWiringContext,
  recentTransitionsBySymbol?: Map<string, DecisionTransitionPresentation>,
  snapshotsBySymbol?: Map<string, DecisionSnapshot>,
  regime?: MarketRegimeClassification | null,
): Record<string, RadarIntelligencePresentation> {
  const neededIds = new Set(
    selectedItems.filter((item) => item.sourceEngine === "radar").map((item) => item.id),
  );
  if (neededIds.size === 0) return {};

  const now = new Date().toISOString();
  const recentTransitionContext = recentTransitionsBySymbol ? { recentTransitionsBySymbol } : undefined;
  const presentations: Record<string, RadarIntelligencePresentation> = {};
  for (const record of radarRecords) {
    if (!neededIds.has(record.radarSituationId)) continue;
    const latestSnapshot = record.primarySymbol ? (snapshotsBySymbol?.get(record.primarySymbol) ?? null) : null;
    presentations[record.radarSituationId] = buildRadarIntelligencePresentation(
      record,
      humanActionContext
        ? {
            now,
            personal: buildRadarSituationPersonalContext(humanActionContext),
            position: resolvePosition(record, humanActionContext),
            latestSnapshot,
          }
        : undefined,
      recentTransitionContext,
      regime,
    );
  }
  return presentations;
}

/** Action-First UX V1 — `assetExcluded` is conservatively always `false` in this wiring: computing it correctly needs a real symbol -> `InvestmentInterest` category mapping this phase doesn't build (see the final report's REMAINING_GAPS). The Human Action Engine itself fully supports and tests this gate; only the production data feed for it is deferred. */
function buildRadarSituationPersonalContext(context: HumanActionWiringContext) {
  return {
    decisionProfile: context.decisionProfile,
    hasDeployableCapital: context.hasDeployableCapital,
    deployableCapitalContext: context.deployableCapitalContext,
    assetExcluded: false,
  };
}

function resolvePosition(record: RadarSituationRecord, context: HumanActionWiringContext) {
  const symbol = record.primarySymbol;
  if (!symbol) return null;
  const base = context.positionsBySymbol.get(symbol);
  if (!base) return null;
  // The record's own `personalRelevance.portfolioWeightPercent` (already
  // computed by the same Radar evaluation pass every other field on this
  // presentation reads from) is authoritative — never let this wiring's
  // own, independently-recomputed weight silently diverge from what the
  // rest of the card/drawer already displays.
  return { ...base, portfolioWeightPercent: record.personalRelevance?.portfolioWeightPercent ?? base.portfolioWeightPercent };
}

async function resolveRepositories(
  repositories?: BackgroundIntelligenceRepositories,
): Promise<BackgroundIntelligenceRepositories> {
  return {
    signalRepository: repositories?.signalRepository ?? (await getSignalRepository()),
    radarRepository: repositories?.radarRepository ?? (await getRadarRepository()),
  };
}

async function fetchRawRecords(
  userId: string,
  repositories?: BackgroundIntelligenceRepositories,
): Promise<{ signalRecords: SignalRecord[]; radarRecords: RadarSituationRecord[] }> {
  const { signalRepository, radarRepository } = await resolveRepositories(repositories);
  const [signalRecords, radarRecords] = await Promise.all([
    signalRepository.listSignalStates(userId),
    radarRepository.listSituations(userId),
  ]);
  return { signalRecords, radarRecords };
}

/**
 * The full, uncapped, unsorted set of items for a user — raw engine truth,
 * no "While You Were Away"/"Wavjor Is Watching" bucketing or caps applied.
 * Used by `getBackgroundIntelligenceForUser` below (which caps/sorts it for
 * Dashboard display) AND by the background orchestration pipeline's
 * notification materialization step (which needs every CRITICAL/ATTENTION
 * item, not just the 3 the Dashboard shows — a real item must never lose
 * its shot at a notification purely because more than 3 items were
 * eligible this evaluation).
 */
export async function getAllBackgroundIntelligenceItemsForUser(
  userId: string,
  repositories?: BackgroundIntelligenceRepositories,
): Promise<BackgroundIntelligenceItem[]> {
  const { signalRecords, radarRecords } = await fetchRawRecords(userId, repositories);
  return [...signalRecords.map(signalToBackgroundItem), ...radarRecords.map(radarToBackgroundItem)];
}

/**
 * `userId` must already be derived server-side from a real session (see
 * `actions.ts`) — this function trusts its caller on scoping the same way
 * every other engine repository does (row-level `userId` filter, no client
 * input shapes anything here). `repositories` is injectable for tests only;
 * production always resolves the real Supabase-backed repositories.
 *
 * `lastSeenWatermark` is the per-user "last viewed the Dashboard" timestamp
 * (`user_settings.background_intelligence_last_seen_at`, `null` if never
 * viewed) — `actions.ts` reads it before calling this and is the only
 * thing that ever advances it, and only after a successful, non-unavailable
 * read (never speculatively, never on failure).
 */
export async function getBackgroundIntelligenceForUser(
  userId: string,
  lastSeenWatermark: string | null,
  repositories?: BackgroundIntelligenceRepositories,
  humanActionContext?: HumanActionWiringContext,
  recentTransitionsBySymbol?: Map<string, DecisionTransitionPresentation>,
  snapshotsBySymbol?: Map<string, DecisionSnapshot>,
): Promise<BackgroundIntelligenceForDashboard> {
  try {
    const { signalRecords, radarRecords } = await fetchRawRecords(userId, repositories);
    const hasAnyBackgroundHistory = signalRecords.length > 0 || radarRecords.length > 0;
    if (!hasAnyBackgroundHistory) return EMPTY_BACKGROUND_INTELLIGENCE;

    const allItemsRaw = [
      ...signalRecords.map(signalToBackgroundItem),
      ...radarRecords.map(radarToBackgroundItem),
    ];
    const allItems = applyLastVisitWatermark(allItemsRaw, lastSeenWatermark);

    const whileYouWereAway = sortByAttention(
      dedupeCrossEngineBySymbol(
        allItems.filter(
          (item) =>
            item.isNewSinceLastVisit &&
            (item.attentionClass === "CRITICAL" ||
              item.attentionClass === "ATTENTION" ||
              item.attentionClass === "NOTABLE"),
        ),
      ),
    ).slice(0, MAX_WHILE_YOU_WERE_AWAY);

    const wavjorIsWatching = sortByAttention(
      dedupeCrossEngineBySymbol(allItems.filter((item) => item.attentionClass === "WATCHING")),
    ).slice(0, MAX_WAVJOR_IS_WATCHING);

    const radarHighlights = sortByAttention(
      allItems.filter(
        (item) =>
          item.sourceEngine === "radar" &&
          (item.attentionClass === "NOTABLE" || item.attentionClass === "WATCHING"),
      ),
    ).slice(0, MAX_RADAR_HIGHLIGHTS);

    const monitoringStatus = deriveBackgroundMonitoringStatus({
      signalRecords,
      radarRecords,
      hasReliableFindings: whileYouWereAway.length > 0,
    });

    // Wavjor Radar Expansion — one shared, cached regime read per request
    // (never per-item); a fetch failure degrades to `null` (REGIME_UNKNOWN
    // downstream on the affected presentation fields only), never breaking
    // the rest of this already-degradable read.
    const regime = await getLiveMarketRegimeContext().catch(() => null);

    const radarPresentations = buildRadarPresentationsFor(
      [...whileYouWereAway, ...wavjorIsWatching, ...radarHighlights],
      radarRecords,
      humanActionContext,
      recentTransitionsBySymbol,
      snapshotsBySymbol,
      regime,
    );

    return {
      whileYouWereAway,
      wavjorIsWatching,
      radarHighlights,
      radarPresentations,
      hasAnyBackgroundHistory,
      unavailable: false,
      monitoringStatus,
    };
  } catch (error) {
    console.error(
      "[background-intelligence/service] getBackgroundIntelligenceForUser() failed — degrading to unavailable, never fabricating state",
      error,
    );
    return UNAVAILABLE_BACKGROUND_INTELLIGENCE;
  }
}

/**
 * Whether `actions.ts` should advance the "since last visit" watermark
 * after this read. Only a genuinely calm result (read succeeded AND zero
 * While-You-Were-Away items) is safe to acknowledge.
 *
 * Root cause this closes: the watermark previously advanced on EVERY
 * successful read, including ones that DID surface findings. Since nothing
 * confirms a given server response was actually the one a user's screen
 * rendered (a duplicate request, a prefetch, a lost network response, or
 * simply a second near-simultaneous read all advance the same column), a
 * read that surfaced real findings could have its own findings permanently
 * hidden by advancing past them before the user ever saw them — a later,
 * genuinely calm read (nothing left to show) is what finally consumes them.
 * This also makes repeated reads over unchanged data idempotent: a
 * non-empty result never mutates state, so an identical follow-up read
 * reproduces the exact same items rather than silently losing them.
 * Matches the existing `!result.unavailable` rule exactly when
 * `whileYouWereAway` is empty; strictly more conservative otherwise.
 */
export function shouldAdvanceWatermark(result: BackgroundIntelligenceForDashboard): boolean {
  return !result.unavailable && result.whileYouWereAway.length === 0;
}

/**
 * The one place any watermark advance is computed — shared by both the
 * calm-read auto-advance path and the explicit client acknowledgement path
 * (`actions.ts`), so both obey the exact same safety rules. Returns `null`
 * when nothing should be written (the caller then skips the write
 * entirely, never issuing a no-op DB call).
 *
 * Two independent guards, always both applied:
 * - Clamped to `nowIso` (server wall-clock at call time): a `candidate`
 *   claiming to be in the future — whether a bogus client-supplied value
 *   or a wall-clock read racing ahead of the data it's meant to reflect —
 *   can never advance the watermark past what the server can vouch for
 *   right now.
 * - Forward-only: a `candidate` that doesn't move strictly past
 *   `currentWatermark` is rejected. This makes repeated/duplicate calls
 *   with the same or an older value safe, idempotent no-ops, and makes it
 *   structurally impossible for any caller to move the watermark backward.
 *
 * `candidate` is never assumed valid — an unparsable value (malformed
 * client input) also returns `null`, fail-closed.
 */
export function resolveWatermarkAdvance(params: {
  candidate: string;
  currentWatermark: string | null;
  nowIso: string;
}): string | null {
  const candidateMs = Date.parse(params.candidate);
  if (Number.isNaN(candidateMs)) return null;

  const nowMs = Date.parse(params.nowIso);
  const clamped = new Date(Math.min(candidateMs, nowMs)).toISOString();

  if (params.currentWatermark !== null && clamped <= params.currentWatermark) return null;

  return clamped;
}
