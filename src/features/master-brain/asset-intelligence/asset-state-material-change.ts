import { evaluateMaterialChange } from "@/features/master-brain/material-change/types";
import type { MaterialChangeEvaluation } from "@/features/master-brain/material-change/types";
import type { AssetState } from "@/features/master-brain/global/types";

/**
 * Master Brain Phase 5 §5.17 — `AssetState`-specific material-change
 * semantics, instantiating the same generic `evaluateMaterialChange()`
 * helper `market-state-material-change.ts`/`setup-state-material-change.ts`
 * already use, with explicit domain rules matching §5.17's own worked
 * examples one-to-one.
 *
 * `isEqual` is a plain hash comparison — `computeAssetStateHash()` already
 * excludes `evaluatedAt`, raw numeric drift, and catalyst/conflict
 * ordering from identity, so "evaluation != material transition" (§5.17's
 * own framing) holds by construction, exactly mirroring `MarketState`'s
 * own hash-based discipline.
 *
 * PROVISIONAL_CALIBRATION_DEFAULT: the reliability-boundary check treats
 * HIGH/MODERATE as "action-usable" and LOW/UNRELIABLE as "not" — not
 * product-approved, a reasonable first bar for "reliability crosses an
 * action-relevant boundary" per §5.17.
 */
function isReliabilityUsable(band: AssetState["reliability"]["band"]): boolean {
  return band === "HIGH" || band === "MODERATE";
}

function catalystIdSet(state: AssetState): Set<string> {
  return new Set(state.catalysts.catalysts.filter((c) => c.isEvidentiary).map((c) => c.id));
}

function catalystSetChanged(previous: AssetState, next: AssetState): boolean {
  const previousSet = catalystIdSet(previous);
  const nextSet = catalystIdSet(next);
  if (previousSet.size !== nextSet.size) return true;
  for (const id of previousSet) {
    if (!nextSet.has(id)) return true;
  }
  return false;
}

function conflictTypeSet(state: AssetState): Set<string> {
  return new Set(state.conflicts.map((c) => c.type));
}

function conflictSetChanged(previous: AssetState, next: AssetState): boolean {
  const previousSet = conflictTypeSet(previous);
  const nextSet = conflictTypeSet(next);
  if (previousSet.size !== nextSet.size) return true;
  for (const type of previousSet) {
    if (!nextSet.has(type)) return true;
  }
  return false;
}

export function isAssetStateMaterialChange(previous: AssetState, next: AssetState): boolean {
  if (previous.setupArchetype.label !== next.setupArchetype.label) return true;
  if (previous.trendDNA.mediumTerm.direction !== next.trendDNA.mediumTerm.direction) return true;
  if (previous.trendDNA.longTerm.direction !== next.trendDNA.longTerm.direction) return true;
  if (previous.priceStructure.structuralEvent !== next.priceStructure.structuralEvent) return true;
  if (previous.relativeStrength.vsMarket.state !== next.relativeStrength.vsMarket.state)
    return true;
  if (previous.fundamentalThesis.health !== next.fundamentalThesis.health) return true;
  if (previous.fundamentalThesis.direction !== next.fundamentalThesis.direction) return true;
  if (catalystSetChanged(previous, next)) return true;
  if (conflictSetChanged(previous, next)) return true;
  if (isReliabilityUsable(previous.reliability.band) !== isReliabilityUsable(next.reliability.band))
    return true;
  return false;
}

function reasonCodesFor(previous: AssetState, next: AssetState): string[] {
  const reasons: string[] = [];
  if (previous.setupArchetype.label !== next.setupArchetype.label)
    reasons.push("asset:archetype-transition");
  if (
    previous.trendDNA.mediumTerm.direction !== next.trendDNA.mediumTerm.direction ||
    previous.trendDNA.longTerm.direction !== next.trendDNA.longTerm.direction
  ) {
    reasons.push("asset:structural-direction-changed");
  }
  if (previous.priceStructure.structuralEvent !== next.priceStructure.structuralEvent)
    reasons.push("asset:structural-event-changed");
  if (previous.relativeStrength.vsMarket.state !== next.relativeStrength.vsMarket.state)
    reasons.push("asset:relative-strength-regime-changed");
  if (
    previous.fundamentalThesis.health !== next.fundamentalThesis.health ||
    previous.fundamentalThesis.direction !== next.fundamentalThesis.direction
  ) {
    reasons.push("asset:fundamental-thesis-changed");
  }
  if (catalystSetChanged(previous, next)) reasons.push("asset:catalyst-set-changed");
  if (conflictSetChanged(previous, next)) reasons.push("asset:conflict-set-changed");
  if (isReliabilityUsable(previous.reliability.band) !== isReliabilityUsable(next.reliability.band))
    reasons.push("asset:reliability-boundary-crossed");
  return reasons;
}

function isEqual(a: AssetState, b: AssetState): boolean {
  return a.stateHash === b.stateHash;
}

export function evaluateAssetStateMaterialChange(
  previous: AssetState | null,
  next: AssetState,
): MaterialChangeEvaluation<AssetState> {
  return evaluateMaterialChange({
    previous,
    next,
    isEqual,
    isMaterial: isAssetStateMaterialChange,
    reasonCodesIfMaterial: previous ? reasonCodesFor(previous, next) : [],
  });
}
