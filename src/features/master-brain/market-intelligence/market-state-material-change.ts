import { evaluateMaterialChange } from "@/features/master-brain/material-change/types";
import type { MaterialChangeEvaluation } from "@/features/master-brain/material-change/types";
import type { MarketState } from "@/features/master-brain/global/types";

/**
 * Master Brain Phase 4 §4.15 — `MarketState`-specific material-change
 * semantics, instantiating the same generic `evaluateMaterialChange()`
 * helper `setup-state-material-change.ts` already uses, with EXPLICIT
 * domain rules matching §4.15's own worked examples one-to-one.
 *
 * `isEqual` is a plain hash comparison — `computeMarketStateHash()`
 * already excludes raw numeric drift, evidence/sector ordering, and every
 * timestamp/memory field from identity (see its own doc comment), so
 * "timestamp-only change" / "tiny numerical drift" / "evidence ordering" /
 * "minor feature noise within the same structural state" (§4.15's own
 * non-material examples) are all already non-changes at the hash level —
 * this module never needs a second layer of numeric-delta tolerance the
 * way `SetupState`'s does for `strengthScore`.
 *
 * PROVISIONAL_CALIBRATION_DEFAULT: `SECTOR_ROTATION_MATERIALITY_COUNT` (2
 * sectors) — not product-approved, a reasonable first bar for "sector
 * leadership materially rotates" per §4.15.
 */
export const SECTOR_ROTATION_MATERIALITY_COUNT = 2;

function rotatedSectorCount(next: MarketState): number {
  return next.sectorRotation.sectors.filter((s) => s.rotated).length;
}

function anomalyTypeSet(state: MarketState): Set<string> {
  return new Set(state.anomalies.map((a) => a.type));
}

function anomalySetChanged(previous: MarketState, next: MarketState): boolean {
  const previousSet = anomalyTypeSet(previous);
  const nextSet = anomalyTypeSet(next);
  if (previousSet.size !== nextSet.size) return true;
  for (const type of previousSet) {
    if (!nextSet.has(type)) return true;
  }
  return false;
}

function counterfactualInvalidationTransition(previous: MarketState, next: MarketState): boolean {
  const wasInvalidating = previous.counterfactual.status === "ACTIVELY_INVALIDATING";
  const nowInvalidating = next.counterfactual.status === "ACTIVELY_INVALIDATING";
  return wasInvalidating !== nowInvalidating;
}

export function isMarketStateMaterialChange(previous: MarketState, next: MarketState): boolean {
  if (previous.regime.label !== next.regime.label) return true;
  if (previous.riskAppetite.state !== next.riskAppetite.state) return true;
  if ((previous.volatilityRegime.band === "STRESS") !== (next.volatilityRegime.band === "STRESS"))
    return true;
  if (previous.breadth.state !== next.breadth.state) return true;
  if (rotatedSectorCount(next) >= SECTOR_ROTATION_MATERIALITY_COUNT) return true;
  if (
    previous.sectorRotation.leadershipConcentration !== next.sectorRotation.leadershipConcentration
  )
    return true;
  if (anomalySetChanged(previous, next)) return true;
  if (counterfactualInvalidationTransition(previous, next)) return true;
  return false;
}

function reasonCodesFor(previous: MarketState, next: MarketState): string[] {
  const reasons: string[] = [];
  if (previous.regime.label !== next.regime.label) reasons.push("market:regime-label-changed");
  if (previous.riskAppetite.state !== next.riskAppetite.state)
    reasons.push("market:risk-appetite-changed");
  if ((previous.volatilityRegime.band === "STRESS") !== (next.volatilityRegime.band === "STRESS")) {
    reasons.push("market:volatility-stress-transition");
  }
  if (previous.breadth.state !== next.breadth.state) reasons.push("market:breadth-state-changed");
  if (
    rotatedSectorCount(next) >= SECTOR_ROTATION_MATERIALITY_COUNT ||
    previous.sectorRotation.leadershipConcentration !== next.sectorRotation.leadershipConcentration
  ) {
    reasons.push("market:sector-leadership-rotated");
  }
  if (anomalySetChanged(previous, next)) reasons.push("market:anomaly-set-changed");
  if (counterfactualInvalidationTransition(previous, next))
    reasons.push("market:counterfactual-invalidation-transition");
  return reasons;
}

/** Mirrors `setup-state-material-change.ts`'s own doc comment on why `isEqual` needs to see more than the hash alone when cross-cutting fields matter — here it doesn't, see this module's own doc comment. */
function isEqual(a: MarketState, b: MarketState): boolean {
  return a.stateHash === b.stateHash;
}

export function evaluateMarketStateMaterialChange(
  previous: MarketState | null,
  next: MarketState,
): MaterialChangeEvaluation<MarketState> {
  return evaluateMaterialChange({
    previous,
    next,
    isEqual,
    isMaterial: isMarketStateMaterialChange,
    reasonCodesIfMaterial: previous ? reasonCodesFor(previous, next) : [],
  });
}
