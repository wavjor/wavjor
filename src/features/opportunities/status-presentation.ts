import type { MarketVenueSession, WavjorActivityState } from "@/features/always-on-status/types";

/**
 * Weekend / Market-Closed Opportunities Audit — the ONE place that decides
 * what, if anything, the Opportunities page's single status line should
 * say. Three independently-real signals feed this, never conflated into
 * one timestamp:
 *
 *   1. SYSTEM HEALTH (`activityState`, `always-on-status/activity-status.ts`)
 *      — is Wavjor's background evaluation pipeline itself actually running
 *      for this user, regardless of whether anything changed? This is the
 *      ONLY signal that can indicate a genuine operational problem (a
 *      provider outage, a stuck scheduler) — it advances on a periodic
 *      10-minute heartbeat independent of price movement, so it is never
 *      quiet merely because a market is closed.
 *   2. DATA STALENESS (`isStale`, `opportunities/service.ts`'s already
 *      session/asset-class-aware `buildScanStatus`) — is the freshest
 *      persisted opportunity older than can be explained by ordinary
 *      market closure?
 *   3. MARKET SESSION (`sessions`, `always-on-status/market-session.ts`) —
 *      is the US equity market simply closed right now (evening, weekend,
 *      holiday-shaped)? A calm, informational fact, never an error.
 *
 * Priority order matters: a genuine system-health problem must never be
 * masked as "just market closed" (a provider outage that happens to occur
 * overnight is still a real outage), so SYSTEM_DELAYED is checked first.
 * `isStale` (already session-aware) is checked next — a market being closed
 * is never used to explain away staleness `buildScanStatus` itself already
 * ruled genuine (e.g. equities stale while crypto is ALSO stale, or
 * staleness beyond `EVIDENCE_STALE_AFTER_HOURS`). Only once both come back
 * clean does an ordinary closed session get its own calm, non-alarming
 * note — never replacing the page, never hiding existing opportunities.
 */

export type OpportunitiesStatusBanner =
  | { kind: "SYSTEM_DELAYED"; label: string }
  | { kind: "STALE"; label: string }
  | { kind: "MARKET_CLOSED"; label: string; note: string };

const MARKET_CLOSED_NOTE =
  "Equity price-driven opportunities may be quieter until the next session. Wavjor is still monitoring news, portfolio context, and 24/7 markets.";

export function resolveOpportunitiesStatusBanner(params: {
  isStale: boolean;
  activityState: WavjorActivityState;
  sessions: MarketVenueSession[];
  /** Pre-composed multi-venue copy from `buildMarketStatusCopy()`; `null` when there's nothing tracked to tailor it to yet — falls back to the plain US-equities session label. */
  marketStatusCopy: string | null;
}): OpportunitiesStatusBanner | null {
  if (params.activityState === "STALE" || params.activityState === "UNAVAILABLE") {
    return {
      kind: "SYSTEM_DELAYED",
      label:
        params.activityState === "UNAVAILABLE"
          ? "Wavjor's background check is unavailable"
          : "Wavjor's background check is delayed",
    };
  }

  if (params.isStale) {
    return { kind: "STALE", label: "Stale — no new activity detected recently" };
  }

  const usEquities = params.sessions.find((session) => session.venue === "US_EQUITIES");
  if (usEquities && !usEquities.isOpen) {
    return {
      kind: "MARKET_CLOSED",
      label: params.marketStatusCopy ?? usEquities.label,
      note: MARKET_CLOSED_NOTE,
    };
  }

  return null;
}
