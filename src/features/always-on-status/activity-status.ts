import { ACTIVITY_STATE_LABEL } from "@/features/always-on-status/labels";
import type { WavjorActivityState, WavjorActivityStatus } from "@/features/always-on-status/types";

/**
 * Always-On Fix V1 Phase 9 — one deterministic freshness health
 * calculation, not scattered magic numbers per component. Bands are
 * relative to the CONFIGURED expected cadence, never a hardcoded absolute
 * number, so this stays correct if the periodic cadence is ever retuned.
 *
 * ACTIVE:      age <= 2x cadence
 * DELAYED:     2x < age <= 4x cadence
 * STALE:       age > 4x cadence
 * UNAVAILABLE: no successful evaluation ever recorded (or an unparseable
 *              timestamp) — never inferred from a missing/failed job, only
 *              from the genuine absence of a `lastCheckedAt`.
 */

/** Matches `PERIODIC_USER_EVALUATION_BUCKET_MINUTES` (`background-orchestration/idempotency.ts`) — kept as an independent constant (not imported) so this presentation-layer module never needs to pull in `server-only` orchestration internals just to know its own default. */
export const DEFAULT_EXPECTED_CADENCE_MINUTES = 10;

const ACTIVE_MULTIPLIER = 2;
const DELAYED_MULTIPLIER = 4;

export function deriveWavjorActivityStatus(params: {
  lastCheckedAt: string | null;
  expectedCadenceMinutes?: number;
  /** Explicit clock for determinism/testing — defaults to now. */
  now?: string;
}): WavjorActivityStatus {
  const expectedCadenceMinutes = params.expectedCadenceMinutes ?? DEFAULT_EXPECTED_CADENCE_MINUTES;

  if (!params.lastCheckedAt) {
    return {
      state: "UNAVAILABLE",
      lastCheckedAt: null,
      expectedCadenceMinutes,
      label: ACTIVITY_STATE_LABEL.UNAVAILABLE,
    };
  }

  const now = params.now ?? new Date().toISOString();
  const nowMs = Date.parse(now);
  const lastMs = Date.parse(params.lastCheckedAt);
  if (Number.isNaN(nowMs) || Number.isNaN(lastMs)) {
    return {
      state: "UNAVAILABLE",
      lastCheckedAt: params.lastCheckedAt,
      expectedCadenceMinutes,
      label: ACTIVITY_STATE_LABEL.UNAVAILABLE,
    };
  }

  const ageMinutes = (nowMs - lastMs) / (60 * 1000);
  const state: WavjorActivityState =
    ageMinutes <= expectedCadenceMinutes * ACTIVE_MULTIPLIER
      ? "ACTIVE"
      : ageMinutes <= expectedCadenceMinutes * DELAYED_MULTIPLIER
        ? "DELAYED"
        : "STALE";

  return {
    state,
    lastCheckedAt: params.lastCheckedAt,
    expectedCadenceMinutes,
    label: ACTIVITY_STATE_LABEL[state],
  };
}
