import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import type { EvidenceFamily } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.2 Phase 8/9 — horizon-aware family relevance. Reuses
 * `thesis-lifecycle`'s own `ThesisHorizon` vocabulary (SWING/MEDIUM_TERM/
 * LONG_TERM/UNKNOWN) rather than inventing a parallel one. Deliberately a
 * lightweight multiplier table, not a strategy model — every family still
 * participates in agreement/contradiction at every horizon, just weighted
 * differently (Phase 9: "do not completely ignore other families").
 */

const DEFAULT_WEIGHT = 1;

/** SWING/short-horizon theses live and die on near-term price action. */
const SWING_WEIGHTS: Partial<Record<EvidenceFamily, number>> = {
  PRICE_MOMENTUM: 1.3,
  VOLUME_LIQUIDITY: 1.3,
  RELATIVE_STRENGTH: 1.2,
  NEWS_CATALYST: 1.2,
  FUNDAMENTAL: 0.7,
  MACRO: 0.7,
  HISTORICAL_BEHAVIOR: 0.8,
};

const MEDIUM_TERM_WEIGHTS: Partial<Record<EvidenceFamily, number>> = {
  FUNDAMENTAL: 1.2,
  SECTOR_PEER: 1.15,
  MACRO: 1.1,
  MARKET_REGIME: 1.05,
  PRICE_MOMENTUM: 0.9,
  VOLUME_LIQUIDITY: 0.85,
};

const LONG_TERM_WEIGHTS: Partial<Record<EvidenceFamily, number>> = {
  FUNDAMENTAL: 1.4,
  MACRO: 1.3,
  SECTOR_PEER: 1.2,
  HISTORICAL_BEHAVIOR: 1.2,
  PRICE_MOMENTUM: 0.6,
  VOLUME_LIQUIDITY: 0.6,
  NEWS_CATALYST: 0.85,
};

const HORIZON_WEIGHTS: Record<ThesisHorizon, Partial<Record<EvidenceFamily, number>>> = {
  SWING: SWING_WEIGHTS,
  MEDIUM_TERM: MEDIUM_TERM_WEIGHTS,
  LONG_TERM: LONG_TERM_WEIGHTS,
  UNKNOWN: {},
};

export function horizonWeightFor(family: EvidenceFamily, horizon: ThesisHorizon): number {
  return HORIZON_WEIGHTS[horizon][family] ?? DEFAULT_WEIGHT;
}

/**
 * Phase 8 — families with real invalidation power for a given horizon. A
 * contradiction here can rise to `CRITICAL` severity; a contradiction
 * outside this set cannot, no matter how strong (Phase 8: "not every family
 * should have equal invalidation power for every thesis"). `NEWS_CATALYST`
 * is critical at every horizon — a confirmed negative catalyst threatens a
 * thesis regardless of timeframe (Phase 25).
 */
const CRITICAL_FAMILIES_BY_HORIZON: Record<ThesisHorizon, ReadonlySet<EvidenceFamily>> = {
  SWING: new Set(["PRICE_MOMENTUM", "VOLUME_LIQUIDITY", "RELATIVE_STRENGTH", "NEWS_CATALYST"]),
  MEDIUM_TERM: new Set(["FUNDAMENTAL", "SECTOR_PEER", "MACRO", "MARKET_REGIME", "NEWS_CATALYST"]),
  LONG_TERM: new Set(["FUNDAMENTAL", "SECTOR_PEER", "MACRO", "HISTORICAL_BEHAVIOR", "NEWS_CATALYST"]),
  UNKNOWN: new Set(["NEWS_CATALYST"]),
};

export function isCriticalFamilyForHorizon(family: EvidenceFamily, horizon: ThesisHorizon): boolean {
  return CRITICAL_FAMILIES_BY_HORIZON[horizon].has(family);
}
