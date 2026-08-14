/**
 * Always-On Fix V1 — the presentation/domain contract for "is Wavjor
 * actually checking on me" and "which markets are actually open right
 * now." Neither type is persisted; both are computed on read from
 * already-existing data (`background-orchestration`'s job history,
 * `lib/market-data.ts`'s session evaluator) — see `service.ts`.
 */

/** Never "LIVE" — Wavjor is scheduled/always-on, not a streaming trading terminal (Phase 10's explicit instruction). */
export type WavjorActivityState = "ACTIVE" | "DELAYED" | "STALE" | "UNAVAILABLE";

export type WavjorActivityStatus = {
  state: WavjorActivityState;
  /** The real last-successful-evaluation timestamp this status was derived from — `null` only for `UNAVAILABLE` (never a fabricated "now"). */
  lastCheckedAt: string | null;
  /** The cadence this status's health bands are relative to — surfaced so the UI/tests never need a second hardcoded copy of the number. */
  expectedCadenceMinutes: number;
  /** Short, honest, non-alarming-when-healthy status label — see `labels.ts`. */
  label: string;
};

export type MarketVenue = "US_EQUITIES" | "CRYPTO";

export type MarketVenueSession = {
  venue: MarketVenue;
  isOpen: boolean;
  label: string;
};
