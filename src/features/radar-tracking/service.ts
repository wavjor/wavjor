import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { resolveSession } from "@/lib/session";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { getDashboardDecisionDataAction } from "@/features/decision-tracking/actions";
import { computePortfolioMetrics } from "@/lib/portfolio-metrics";
import { buildHoldingsRows } from "@/features/portfolio-intelligence/v2-composer";
import {
  buildRadarCandidateItems,
  buildRadarOpportunityItems,
  buildRadarOwnedItems,
} from "@/features/radar-tracking/composer";
import type { RadarTrackingData } from "@/features/radar-tracking/types";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const EMPTY_RADAR_TRACKING_DATA: RadarTrackingData = {
  owned: [],
  opportunities: [],
  candidates: [],
};

/**
 * Radar Tracking Foundation V1 (Phase 3) — candidate tracking DELIBERATELY
 * reuses `watchlist_items` (features/watchlist/) verbatim rather than a new
 * table or a `tracking_tier` column. Audited before deciding (per this
 * phase's own instruction): `watchlistSymbols` is already threaded through
 * `assessPersonalRelevance`/`deriveRadarRelevance`/`deriveUserRelevance`/
 * `runRadarEngine`/`buildDiscoveryRadarInputForUser` — i.e. a watchlist
 * symbol ALREADY receives deep Radar/Signal-Engine tracking today; it is
 * not a separate, weaker "just a price list" concept anywhere in this
 * codebase. Building a second, parallel tracking table would fork the very
 * concept the master rebuild prompt explicitly said must stay unified
 * ("watchlist/favorite semantics must NOT be conflated with Radar
 * deep-tracking semantics" reads, in this codebase's actual current state,
 * as "keep them the ONE thing they already are" rather than "split them
 * apart"). `addWatchlistSymbol`/`removeWatchlistSymbol` already satisfy
 * this phase's "explicit action only" and "remove action exists"
 * requirements without any new code — Phase 4's UI is free to relabel this
 * surface "Değerlendirebileceklerin" without any backend change.
 *
 * GLOBAL POSITION TRANSITION RULE: `clearCandidateTrackingOnPositionOpened`
 * below is called from `features/portfolio/actions.ts`'s `openPosition`
 * action immediately after a successful open. It simply deletes the
 * watchlist_items row for that symbol (if any) — chosen over a
 * "resolved"/status column because watchlist_items carries no other
 * metadata to begin with, and an owned position has no meaningful use for
 * also appearing in "candidates I'm evaluating." This can never lose the
 * recommendation-execution link (`recommendation_event_id`/
 * `recommended_amount`) Phase 1 built, because that link lives entirely on
 * `portfolio_transactions` — a table with zero relationship to
 * `watchlist_items` — so deleting a watchlist row neither touches nor
 * depends on it.
 */
export async function clearCandidateTrackingOnPositionOpened(
  supabase: SupabaseServerClient,
  userId: string,
  symbol: string,
): Promise<void> {
  await supabase.from("watchlist_items").delete().eq("user_id", userId).eq("symbol", symbol);
}

/**
 * The one server-side read every Radar tracking surface (Phase 4's UI) will
 * call — composes an already-computed `PersonalSummaryInput` (holdings/cash/
 * exchange rates/watchlist symbols) with already-persisted Decision Tracking
 * state into the three read-model lists. Self-resolves the session, same
 * discipline as `getDashboardDecisionDataAction()`/`getPortfolioPageData()`
 * — never accepts a client-supplied user id. Dev-preview and a session-less
 * request both degrade to the honest empty shape, never a fabricated list.
 */
export async function getRadarTrackingData(): Promise<RadarTrackingData> {
  const { user, isPreview } = await resolveSession();
  if (!user || isPreview) return EMPTY_RADAR_TRACKING_DATA;

  const [personalSummaryInput, decisionData] = await Promise.all([
    getServerPersonalSummaryInput(),
    getDashboardDecisionDataAction(),
  ]);

  if (!personalSummaryInput) return EMPTY_RADAR_TRACKING_DATA;

  const { holdings, cashBalance, exchangeRates = {}, watchlistSymbols } = personalSummaryInput;
  const metrics = computePortfolioMetrics(holdings, cashBalance, exchangeRates);
  const holdingsRows = buildHoldingsRows({
    holdings,
    metrics,
    exchangeRates,
    snapshots: decisionData.snapshots,
  });
  const ownedSymbols = new Set(holdings.map((holding) => holding.symbol));

  return {
    owned: buildRadarOwnedItems({
      holdingsRows,
      snapshots: decisionData.snapshots,
      recentTransitions: decisionData.recentTransitions,
    }),
    opportunities: buildRadarOpportunityItems({
      recentTransitions: decisionData.recentTransitions,
      ownedSymbols,
    }),
    candidates: buildRadarCandidateItems({
      watchlistSymbols,
      ownedSymbols,
      snapshots: decisionData.snapshots,
    }),
  };
}
