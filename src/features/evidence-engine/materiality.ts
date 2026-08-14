import type { HealthDeltaMateriality } from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 29/30 — health-delta materiality AND hysteresis
 * share one threshold, deliberately: a score movement too small to count as
 * "meaningful" is exactly the movement `thesis-health.ts` should refuse to
 * let flip `ThesisHealthState` across a band boundary (Phase 30 — "do not
 * make one noisy tick produce Sell then Hold then Sell"). One rule, two
 * consumers, never two thresholds to keep in sync.
 */

export const MINOR_DELTA_CEILING = 5; // |delta| < 5 -> MINOR (effectively stable, hysteresis holds the previous state)
export const MEANINGFUL_DELTA_CEILING = 20; // 5 <= |delta| < 20 -> MEANINGFUL; >= 20 -> MAJOR

export function materialityOf(delta: number): HealthDeltaMateriality {
  const magnitude = Math.abs(delta);
  if (magnitude < MINOR_DELTA_CEILING) return "MINOR";
  if (magnitude < MEANINGFUL_DELTA_CEILING) return "MEANINGFUL";
  return "MAJOR";
}

/** Hysteresis gate: a state transition is only ever accepted on a MEANINGFUL+ delta — a MINOR wobble keeps the previous state, preventing flip-flop across a band boundary. */
export function isHysteresisBlocked(delta: number): boolean {
  return materialityOf(delta) === "MINOR";
}
