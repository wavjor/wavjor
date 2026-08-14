import { isUsMarketSessionOpen } from "@/lib/market-data";
import type { MarketVenue, MarketVenueSession } from "@/features/always-on-status/types";

/**
 * Always-On Fix V1 Phase 13/14 — the one place multi-market session status
 * is computed. Fixes the audited bug at its root: every prior "Markets
 * open/closed" surface read `isUsMarketSessionOpen()` as if it meant
 * "the market" (singular, universal), when it has only ever meant US
 * equities. This module normalizes session status PER VENUE instead — US
 * equities and crypto (always open) are the two currently-supported
 * venues; BIST/forex/commodities are not modeled (this app has no session
 * evaluator for them yet), so they are simply absent from the list rather
 * than faked.
 */

export function resolveMultiMarketSessionStatus(now: Date = new Date()): MarketVenueSession[] {
  const usOpen = isUsMarketSessionOpen(now);
  return [
    {
      venue: "US_EQUITIES",
      isOpen: usOpen,
      label: usOpen ? "US markets open" : "US markets closed",
    },
    {
      venue: "CRYPTO",
      isOpen: true,
      label: "Crypto trading",
    },
  ];
}

/**
 * Phase 16 — user-relevance-aware Dashboard copy. Never returns a bare
 * "Markets closed" (the audited bug); either a truthful per-venue summary,
 * a crypto-prioritized line, or `null` (omitted entirely) when there's no
 * grounding to say anything useful yet (a brand-new user with nothing
 * tracked).
 */
export function buildMarketStatusCopy(params: {
  sessions: MarketVenueSession[];
  /** `false` for a user with no holdings/watchlist at all — market-session commentary has nothing to be relevant TO yet. */
  hasTrackedAssets: boolean;
  /** `true` only when every asset class the user holds/watches is crypto — prioritizes the always-open venue instead of leading with an equities line that isn't relevant to them. */
  cryptoOnly: boolean;
}): string | null {
  if (!params.hasTrackedAssets) return null;

  const findVenue = (venue: MarketVenue) => params.sessions.find((session) => session.venue === venue);
  const crypto = findVenue("CRYPTO");
  if (params.cryptoOnly) return crypto?.label ?? null;

  const usEquities = findVenue("US_EQUITIES");
  if (usEquities && crypto) return `${usEquities.label} · ${crypto.label}`;
  return usEquities?.label ?? crypto?.label ?? null;
}
