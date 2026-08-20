import { evaluateMaterialChange } from "@/features/master-brain/material-change/types";
import type { MaterialChangeEvaluation } from "@/features/master-brain/material-change/types";
import type { SetupState } from "@/features/master-brain/global/types";

/**
 * Master Brain — `SetupState`-specific material-change semantics (§2.4).
 * Instantiates `material-change/types.ts`'s generic `evaluateMaterialChange`
 * helper with domain rules for `SetupState` specifically — this module does
 * NOT copy `decision-tracking/transition.ts`'s exact per-action materiality
 * logic (that stays exactly as it is, untouched), it reuses the same
 * PRINCIPLE ("evaluation happened" ≠ "material change") for a different,
 * purely-global state shape.
 *
 * `isEqual` is a hash comparison (`stateHash`, §2.5) — two states with the
 * same hash are semantically identical (ordering-only/volatile-metadata
 * differences already excluded by the hash itself), so `isEqual` alone
 * correctly treats a same-day reordering of the same evidence, or a
 * re-evaluation that changed nothing, as "not changed" without needing its
 * own separate deep-equality logic.
 *
 * `isMaterial` only ever runs when `isEqual` already says something
 * changed, and applies EXPLICIT, DETERMINISTIC boundary rules — never
 * "any hash difference is material" (that would make ordering-sensitive
 * noise material, which is exactly the bug this module exists to avoid;
 * the hash already filters ordering, but a genuinely different evidence
 * SET or a tiny in-band strength wobble should still not always cross the
 * materiality bar).
 */

/** Mirrors `signal-engine/lifecycle.ts`'s own `MATERIAL_STRENGTH_SCORE_DELTA` constant (15) as a documented, independent policy choice for THIS shadow contract — not an import of the legacy engine's constant, so the two are free to diverge without either one silently changing the other's behavior. */
export const SETUP_MATERIAL_STRENGTH_SCORE_DELTA = 15;

const STRENGTH_BAND_RANK: Record<SetupState["strengthBand"], number> = {
  NONE: 0,
  WEAK: 1,
  MODERATE: 2,
  STRONG: 3,
};

const RELIABILITY_RANK: Record<string, number> = {
  UNRELIABLE: 0,
  LOW: 1,
  MODERATE: 2,
  HIGH: 3,
};

/** STALE is the one freshness state that's "action-relevant" — crossing into or out of it is what matters, not AGING/FRESH churn between themselves. */
function isActionRelevantStale(state: SetupState["freshness"]["state"]): boolean {
  return state === "STALE";
}

export function isSetupStateMaterialChange(previous: SetupState, next: SetupState): boolean {
  if (previous.direction !== next.direction) return true;

  const bandDelta =
    STRENGTH_BAND_RANK[next.strengthBand] - STRENGTH_BAND_RANK[previous.strengthBand];
  if (bandDelta !== 0) return true;
  const scoreDelta = Math.abs(next.strengthScore - previous.strengthScore);
  if (scoreDelta >= SETUP_MATERIAL_STRENGTH_SCORE_DELTA) return true;

  if (previous.timeHorizon !== next.timeHorizon) return true;

  const reliabilityDelta =
    RELIABILITY_RANK[next.reliability.band] - RELIABILITY_RANK[previous.reliability.band];
  if (reliabilityDelta !== 0) return true;

  if (
    isActionRelevantStale(previous.freshness.state) !== isActionRelevantStale(next.freshness.state)
  ) {
    return true;
  }

  const previousEvidenceIds = new Set(previous.evidence.map((item) => item.evidenceId));
  const nextEvidenceIds = new Set(next.evidence.map((item) => item.evidenceId));
  const evidenceSetChanged =
    previousEvidenceIds.size !== nextEvidenceIds.size ||
    [...previousEvidenceIds].some((id) => !nextEvidenceIds.has(id));
  if (evidenceSetChanged) return true;

  return false;
}

function reasonCodesFor(previous: SetupState, next: SetupState): string[] {
  const reasons: string[] = [];
  if (previous.direction !== next.direction) reasons.push("setup:direction-changed");
  if (STRENGTH_BAND_RANK[next.strengthBand] !== STRENGTH_BAND_RANK[previous.strengthBand]) {
    reasons.push("setup:strength-band-changed");
  } else if (
    Math.abs(next.strengthScore - previous.strengthScore) >= SETUP_MATERIAL_STRENGTH_SCORE_DELTA
  ) {
    reasons.push("setup:strength-score-material-move");
  }
  if (previous.timeHorizon !== next.timeHorizon) reasons.push("setup:time-horizon-changed");
  if (RELIABILITY_RANK[next.reliability.band] !== RELIABILITY_RANK[previous.reliability.band]) {
    reasons.push("setup:reliability-boundary-crossed");
  }
  if (
    isActionRelevantStale(previous.freshness.state) !== isActionRelevantStale(next.freshness.state)
  ) {
    reasons.push("setup:freshness-stale-transition");
  }
  const previousEvidenceIds = new Set(previous.evidence.map((item) => item.evidenceId));
  const nextEvidenceIds = new Set(next.evidence.map((item) => item.evidenceId));
  if (
    previousEvidenceIds.size !== nextEvidenceIds.size ||
    [...previousEvidenceIds].some((id) => !nextEvidenceIds.has(id))
  ) {
    reasons.push("setup:evidence-set-changed");
  }
  return reasons;
}

/**
 * `stateHash` alone is NOT sufficient for `isEqual`: it deliberately
 * excludes `freshness`/`reliability` (§2.5 — those are cross-cutting
 * annotations, not part of a setup's own semantic identity), but a
 * reliability- or freshness-only transition IS one of this module's own
 * material dimensions (§2.4). If `isEqual` were hash-only, the generic
 * `evaluateMaterialChange` helper would short-circuit to "unchanged"
 * before `isMaterial` ever ran, and a reliability/freshness-only
 * transition could never be detected as a change at all — so `isEqual`
 * here also compares `freshness.state`/`reliability.band`, the two
 * cross-cutting fields this module's own materiality rules examine.
 */
function isEqual(a: SetupState, b: SetupState): boolean {
  return (
    a.stateHash === b.stateHash &&
    a.freshness.state === b.freshness.state &&
    a.reliability.band === b.reliability.band
  );
}

export function evaluateSetupStateMaterialChange(
  previous: SetupState | null,
  next: SetupState,
): MaterialChangeEvaluation<SetupState> {
  return evaluateMaterialChange({
    previous,
    next,
    isEqual,
    isMaterial: isSetupStateMaterialChange,
    reasonCodesIfMaterial: previous ? reasonCodesFor(previous, next) : [],
  });
}
