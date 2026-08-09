import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { RadarEvidenceRef, RadarFreshnessState } from "@/features/radar-engine/types";

/**
 * Radar freshness — the LOCKED TRUST RULE, same discipline as the (frozen)
 * Signal Engine's freshness module but with Radar's own tuning constants
 * (deliberately duplicated, not imported, so tuning one engine can never
 * silently retune the other frozen one).
 *
 * Measured on each evidence item's `observedAt` against the explicit
 * `evaluatedAt` clock — never a wall-clock read. Only live (evidentiary,
 * non-simulated) evidence is ever measured: mock data cannot make a
 * situation look fresh.
 */

export const EVIDENCE_FRESH_MAX_HOURS = 24;
/**
 * Evidence older than this is excluded from support (fail-closed) and marks
 * the situation STALE.
 *
 * PRE-FREEZE FIX (locked trust rule): staleness is a TRUST/ROUTING fact
 * only — it degrades freshness and blocks delivery eligibility, and it
 * must NEVER by itself manufacture a lifecycle transition. Absence of
 * reconfirmation does not prove the real-world situation ended; it only
 * proves Wavjor cannot currently vouch for its currency. There used to be
 * a `RESOLVE_AFTER_HOURS` constant that auto-RESOLVED a situation whose
 * evidence aged past 168h — that rule conflated "no reconfirmation" with
 * "situation ended" and has been removed (see `lifecycle.ts`'s module doc
 * comment for the full reasoning).
 */
export const EVIDENCE_STALE_AFTER_HOURS = 72;

/** `null` when either timestamp doesn't parse — callers must fail closed (treat as not-current), never assume freshness. */
export function ageInHours(observedAt: string, evaluatedAt: string): number | null {
  const observed = Date.parse(observedAt);
  const evaluated = Date.parse(evaluatedAt);
  if (Number.isNaN(observed) || Number.isNaN(evaluated)) return null;
  return (evaluated - observed) / (1000 * 60 * 60);
}

export function classifyAge(hours: number | null): RadarFreshnessState {
  if (hours === null) return "UNKNOWN";
  if (hours <= EVIDENCE_FRESH_MAX_HOURS) return "FRESH";
  if (hours <= EVIDENCE_STALE_AFTER_HOURS) return "AGING";
  return "STALE";
}

/** The NEWEST live evidence item's age in hours — `null` when no live evidence exists or no timestamp parses. The single number both staleness and RESOLVED aging are derived from. */
export function newestLiveEvidenceAgeHours(
  refs: RadarEvidenceRef[],
  evaluatedAt: string,
): number | null {
  let newest: number | null = null;
  for (const ref of refs) {
    if (!isEvidentiaryProvenance(ref.provenance) || ref.isSimulated) continue;
    const age = ageInHours(ref.observedAt, evaluatedAt);
    if (age === null) continue;
    if (newest === null || age < newest) newest = age;
  }
  return newest;
}

/**
 * Situation-level freshness: the newest live evidence item's age band,
 * measured over EVERY live ref regardless of support exclusion — a
 * situation whose only live evidence is stale honestly reads STALE
 * (fail-closed visibility), never UNKNOWN. No live evidence at all →
 * UNKNOWN, and live evidence with no parseable timestamp → STALE (cannot
 * prove currency → not current).
 */
export function computeRadarFreshness(
  refs: RadarEvidenceRef[],
  evaluatedAt: string,
): { state: RadarFreshnessState; reasons: string[] } {
  const hasLive = refs.some((ref) => isEvidentiaryProvenance(ref.provenance) && !ref.isSimulated);
  if (!hasLive) {
    return { state: "UNKNOWN", reasons: ["freshness:no-live-evidence"] };
  }
  const newestAge = newestLiveEvidenceAgeHours(refs, evaluatedAt);
  if (newestAge === null) {
    return { state: "STALE", reasons: ["freshness:live-evidence-age-unparseable"] };
  }
  return {
    state: classifyAge(newestAge),
    reasons: [`freshness:newest-live-evidence-age-hours=${Math.round(newestAge * 10) / 10}`],
  };
}

/** The situation's own provenance/simulation trust state, derived fail-closed from its evidence pool — same rules as the Signal Engine's `deriveTrust`. */
export function deriveRadarTrust(refs: RadarEvidenceRef[]): {
  provenance: RadarEvidenceRef["provenance"];
  isSimulated: boolean;
} {
  const hasLiveSupport = refs.some(
    (ref) =>
      ref.supportStatus === "SUPPORTING" &&
      isEvidentiaryProvenance(ref.provenance) &&
      !ref.isSimulated,
  );
  if (hasLiveSupport) return { provenance: "LIVE", isSimulated: false };

  const hasAnyLive = refs.some(
    (ref) => isEvidentiaryProvenance(ref.provenance) && !ref.isSimulated,
  );
  if (hasAnyLive) return { provenance: "UNAVAILABLE", isSimulated: false };

  if (refs.length > 0) return { provenance: "MOCK", isSimulated: true };
  return { provenance: "UNAVAILABLE", isSimulated: false };
}
