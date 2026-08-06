import type { WatchlistChange } from "@/features/personal-intelligence/types";

/**
 * Section 11 — novelty must never claim a historical change this app can't
 * actually verify. There is no persisted portfolio-snapshot or
 * intelligence-history table yet (confirmed absent from every migration in
 * `supabase/migrations/`), so an evaluator describing pure *current state*
 * (health, concentration, diversification, market environment/session,
 * stress exposure, volatility, performance driver/drag) has no honest way to
 * say "this changed since last time." Those evaluators use this neutral
 * baseline instead of fabricating a trend — see section 33's "Future
 * Extension" list (portfolio snapshots, historical intelligence) for what
 * would need to exist before novelty could become state-comparison-based.
 */
export const BASELINE_STATE_NOVELTY = 50;

/** A watchlist symbol added within this window is genuinely novel — real, from `watchlist_items.created_at` (`WatchlistChange.addedAt`), not an inferred trend. */
const RECENT_WATCHLIST_NOVELTY_WINDOW_DAYS = 3;

export function noveltyFromWatchlistChange(change: WatchlistChange | undefined): number {
  if (!change) return BASELINE_STATE_NOVELTY;
  const ageDays = (Date.now() - new Date(change.addedAt).getTime()) / (24 * 60 * 60 * 1000);
  return ageDays <= RECENT_WATCHLIST_NOVELTY_WINDOW_DAYS ? 90 : BASELINE_STATE_NOVELTY;
}

/**
 * A false->true alert-condition transition detected in *this* run is a real,
 * edge-triggered fact `runPersonalAlertCheckForSession()`/
 * `runAlertCheckForSession()` (`features/alerts/trigger-engine.ts`) already
 * compute — not a claim this module invents about the past.
 */
export function noveltyFromFreshTransition(isFreshTransition: boolean): number {
  return isFreshTransition ? 95 : BASELINE_STATE_NOVELTY;
}
