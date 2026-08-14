import "server-only";
import { resolveSession } from "@/lib/session";
import { getLastSuccessfulUserEvaluationAtForProduction } from "@/features/background-orchestration/persistence";
import { deriveWavjorActivityStatus } from "@/features/always-on-status/activity-status";
import { resolveMultiMarketSessionStatus, buildMarketStatusCopy } from "@/features/always-on-status/market-session";
import type { WavjorActivityStatus, MarketVenueSession } from "@/features/always-on-status/types";

/**
 * Always-On Fix V1 — the ONE Dashboard-facing read this whole feature
 * exposes. Session-resolving: derives the heartbeat status strictly for
 * the CURRENT user (Phase 27 — never accepts a client-supplied userId,
 * never exposes another user's id/job payloads/queue state). Dev-preview
 * and unauthenticated callers get an honest `UNAVAILABLE` status — never a
 * fabricated "Checked Nm ago" (Phase 34's explicit "no fake timestamps"
 * rule applies here too: there is no real background evaluation history
 * for a demo user, so none is invented).
 */
export async function getServerWavjorActivityStatus(): Promise<WavjorActivityStatus> {
  const { user } = await resolveSession();
  if (!user) {
    return deriveWavjorActivityStatus({ lastCheckedAt: null });
  }
  const lastCheckedAt = await getLastSuccessfulUserEvaluationAtForProduction(user.id);
  return deriveWavjorActivityStatus({ lastCheckedAt });
}

export type MarketStatusForUser = {
  sessions: MarketVenueSession[];
  /** Pre-composed Dashboard copy — `null` means omit the market-status line entirely (Phase 16). */
  copy: string | null;
};

/**
 * Phase 16 — resolves which venues are relevant to THIS user from their own
 * real holdings/watchlist asset types (cheap, indexed, RLS-scoped reads —
 * zero provider calls) and composes the corrected, never-generic
 * "Markets closed" copy. Dev-preview/unauthenticated: still returns the
 * real, correct multi-venue session status, just with no tracked-asset
 * relevance to tailor it (`hasTrackedAssets: false` → `copy: null`).
 */
export async function getServerMarketStatusForUser(): Promise<MarketStatusForUser> {
  const sessions = resolveMultiMarketSessionStatus();
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) {
    return { sessions, copy: null };
  }

  try {
    const [{ data: portfolios }, { count: watchlistCount }] = await Promise.all([
      supabase.from("portfolios").select("id").eq("user_id", user.id),
      supabase
        .from("watchlist_items")
        .select("*", { count: "exact", head: true })
        .eq("user_id", user.id),
    ]);

    const portfolioIds = (portfolios ?? []).map((row) => row.id);
    let holdingAssetTypes: string[] = [];
    if (portfolioIds.length > 0) {
      const { data: holdings } = await supabase
        .from("portfolio_holdings")
        .select("asset_type")
        .in("portfolio_id", portfolioIds);
      holdingAssetTypes = (holdings ?? []).map((row) => row.asset_type);
    }

    const hasTrackedAssets = holdingAssetTypes.length > 0 || (watchlistCount ?? 0) > 0;
    // Watchlist symbols carry no asset-type column (see `watchlist_items`'
    // own schema comment) — "crypto only" can only be determined from real
    // holdings; a crypto-only watchlist with no holdings falls through to
    // the safe dual-venue default rather than a guess.
    const cryptoOnly = holdingAssetTypes.length > 0 && holdingAssetTypes.every((type) => type === "crypto");

    const copy = buildMarketStatusCopy({ sessions, hasTrackedAssets, cryptoOnly });
    return { sessions, copy };
  } catch (error) {
    console.error(
      "[always-on-status/service] resolving user asset-class relevance failed — omitting tailored market copy",
      error,
    );
    return { sessions, copy: null };
  }
}
