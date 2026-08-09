import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { SignalEvidenceRef, SignalFreshnessState } from "@/features/signal-engine/types";

/**
 * Signal Engine freshness — the LOCKED TRUST RULE's deterministic
 * implementation: if data is not current enough, Wavjor must not behave as
 * if it is current.
 *
 * Freshness is measured on each supporting situation's `observedAt` (when
 * the intelligence stack actually observed/built it) against the explicit
 * `evaluatedAt` clock the caller passed — never a hidden wall-clock read.
 * Only LIVE (evidentiary, non-simulated) evidence is ever measured: mock
 * data cannot make a signal look fresh any more than it can support one.
 */

export const EVIDENCE_FRESH_MAX_HOURS = 24;
/** Evidence older than this is excluded from direction/strength support entirely (fail-closed, see `evidence.ts`) and marks the signal STALE. */
export const EVIDENCE_STALE_AFTER_HOURS = 72;

/** `null` when either timestamp doesn't parse — the caller must fail closed (treat as not-current), never assume freshness. */
export function ageInHours(observedAt: string, evaluatedAt: string): number | null {
  const observed = Date.parse(observedAt);
  const evaluated = Date.parse(evaluatedAt);
  if (Number.isNaN(observed) || Number.isNaN(evaluated)) return null;
  return (evaluated - observed) / (1000 * 60 * 60);
}

export function classifyAge(hours: number | null): SignalFreshnessState {
  if (hours === null) return "UNKNOWN";
  if (hours <= EVIDENCE_FRESH_MAX_HOURS) return "FRESH";
  if (hours <= EVIDENCE_STALE_AFTER_HOURS) return "AGING";
  return "STALE";
}

/**
 * The signal-level freshness state: the NEWEST live evidence item's age
 * band. Computed over every live (evidentiary provenance, not simulated)
 * evidence ref regardless of whether staleness later excluded it from
 * support — so a signal whose only live evidence is stale honestly reads
 * STALE (fail-closed visibility), not UNKNOWN. No live evidence at all →
 * UNKNOWN.
 */
export function computeFreshness(
  refs: SignalEvidenceRef[],
  evaluatedAt: string,
): { state: SignalFreshnessState; reasons: string[] } {
  const liveRefs = refs.filter(
    (ref) => isEvidentiaryProvenance(ref.provenance) && !ref.isSimulated,
  );
  if (liveRefs.length === 0) {
    return { state: "UNKNOWN", reasons: ["freshness:no-live-evidence"] };
  }

  let newestAge: number | null = null;
  for (const ref of liveRefs) {
    const age = ageInHours(ref.observedAt, evaluatedAt);
    if (age === null) continue;
    if (newestAge === null || age < newestAge) newestAge = age;
  }

  if (newestAge === null) {
    // Live evidence exists but no timestamp parsed — fail closed.
    return { state: "STALE", reasons: ["freshness:live-evidence-age-unparseable"] };
  }

  const state = classifyAge(newestAge);
  return {
    state,
    reasons: [`freshness:newest-live-evidence-age-hours=${Math.round(newestAge * 10) / 10}`],
  };
}

/**
 * The signal's own provenance/simulation trust state, derived fail-closed
 * from its evidence pool: LIVE only when at least one SUPPORTING live item
 * exists; MOCK when the pool contains only simulated/mock items;
 * UNAVAILABLE when there is no evidence at all. Never upgraded, never
 * defaulted to LIVE.
 */
export function deriveTrust(refs: SignalEvidenceRef[]): {
  provenance: SignalEvidenceRef["provenance"];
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
  if (hasAnyLive) {
    // Live evidence exists but none of it supports (stale/non-directional) —
    // the signal is grounded in real data that is not usable: not simulated,
    // but never presented as live support either.
    return { provenance: "UNAVAILABLE", isSimulated: false };
  }

  if (refs.length > 0) return { provenance: "MOCK", isSimulated: true };
  return { provenance: "UNAVAILABLE", isSimulated: false };
}
