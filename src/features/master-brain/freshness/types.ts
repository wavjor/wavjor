/**
 * Master Brain — canonical Freshness contract (§1.8).
 *
 * `features/refresh-policy/policy.ts` was audited (`WAVJOR-BRAIN-REBUILD-
 * IMPLEMENTATION-AUDIT.md` §12, `WAVJOR-LEGACY-DELETION-INVENTORY.md` §3)
 * as real, tested, and orphaned — its one function (`decideRefreshAction`)
 * is REUSED here for its age/threshold math rather than reimplemented; see
 * `freshness.ts`. Classification: ADAPT — its vocabulary
 * (`READ_PERSISTED`/`PRIORITY_REEVALUATE`) is a UI-refresh-action framing,
 * narrower than the full state this contract needs to represent, so this
 * module wraps it rather than replacing it.
 */

export type FreshnessState = "FRESH" | "AGING" | "STALE" | "UNKNOWN";

/** Whether the underlying data needed to even judge freshness is present at all — kept separate from `FreshnessState` so "no data" is never confused with "stale data". */
export type DataAvailabilityState = "AVAILABLE" | "PARTIAL" | "UNAVAILABLE";

export type CanonicalFreshness = {
  /** When THIS Brain state was computed — the evaluation clock, never `Date.now()` read internally. */
  evaluatedAt: string;
  /** The most recent real observation this state is grounded in — `null` when `dataAvailability` is `UNAVAILABLE`. */
  latestObservationAt: string | null;
  /** `latestObservationAt` to `evaluatedAt`, in minutes — `null` when there's no observation to measure from. */
  ageMinutes: number | null;
  /** The cadence this kind of state is expected to refresh at (mirrors `background-orchestration/cadence.ts`'s per-asset-class minutes) — a declared expectation, not a guarantee. */
  expectedCadenceMinutes: number | null;
  state: FreshnessState;
  dataAvailability: DataAvailabilityState;
  reasons: string[];
};

/**
 * A state that mixes a live (request-time) input with a persisted
 * (background-tick) input — e.g. live position value next to a persisted
 * decision snapshot, the exact already-shipped characteristic the Brain
 * rebuild audit documents in §7 — MUST carry both freshness values
 * separately, never one blended timestamp that conceals which part is
 * live and which is stale.
 */
export type MixedFreshness = {
  live: CanonicalFreshness;
  persisted: CanonicalFreshness;
};
