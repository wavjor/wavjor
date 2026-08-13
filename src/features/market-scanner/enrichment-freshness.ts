import type { CheapPulseSnapshot, GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Final Production Wiring Phase — the Enrichment Freshness Gate. Selective
 * Enrichment (`enrichment.ts`) is the expensive stage (one historical-price
 * fetch per candidate); re-running it every ~20-minute scan for a symbol
 * whose momentum picture hasn't meaningfully changed just burns provider
 * calls for no new information. This module is pure/zero-I/O: it only
 * decides, from already-computed state, whether a re-fetch is warranted.
 */

/** A symbol's enrichment is reusable for up to this long before a re-fetch is warranted regardless of anything else. */
export const ENRICHMENT_FRESHNESS_MINUTES = 60;

/** Bypasses the freshness window when the real move has accelerated by at least this many percentage points since the last enrichment — "meaningfully warranted" never waits out the cooldown. */
const REACCELERATION_THRESHOLD_PERCENT = 3;

function minutesSince(previousAt: string, evaluatedAt: string): number | null {
  const previousMs = Date.parse(previousAt);
  const nowMs = Date.parse(evaluatedAt);
  if (Number.isNaN(previousMs) || Number.isNaN(nowMs)) return null;
  return (nowMs - previousMs) / 60_000;
}

/**
 * `true` means "skip enrichment this scan, reuse the previous candidate's
 * `SelectiveEnrichment` verbatim." Fails closed toward RE-enriching (never
 * toward silently reusing stale data) whenever freshness can't be honestly
 * established:
 * - no previous record, or the previous scan never actually computed
 *   enrichment for it → always (re)try;
 * - the previous enrichment reported `momentumPercent: null` (insufficient
 *   history last time) → always retry, cheap to check again since the
 *   candidate already qualifies;
 * - unparseable timestamps → never trust a freshness claim it can't verify.
 */
export function isEnrichmentStillFresh(
  pulse: CheapPulseSnapshot,
  previous: GlobalCandidateState | null,
  evaluatedAt: string,
): boolean {
  if (!previous?.enrichment || previous.enrichmentComputedAt === null) return false;
  if (previous.enrichment.momentumPercent === null) return false;

  const age = minutesSince(previous.enrichmentComputedAt, evaluatedAt);
  if (age === null || age < 0 || age >= ENRICHMENT_FRESHNESS_MINUTES) return false;

  const acceleration = Math.abs(pulse.changePercent) - Math.abs(previous.cheapPulse.changePercent);
  if (acceleration >= REACCELERATION_THRESHOLD_PERCENT) return false;

  return true;
}
