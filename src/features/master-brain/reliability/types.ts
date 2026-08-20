/**
 * Master Brain — canonical Reliability contract (§1.9).
 *
 * Deliberately NOT a fake single "confidence %". Reliability is a
 * STRUCTURED degradation record, separate from action strength (which
 * lives on the state itself, e.g. `SetupState`'s own strength score) —
 * mirrors this codebase's existing `HumanActionConfidenceBand`/
 * `confidencePercent` split (`human-action-engine/presentation.ts`), which
 * this module does NOT reinterpret or replace.
 */

export type ReliabilityBand = "HIGH" | "MODERATE" | "LOW" | "UNRELIABLE";

export type ReliabilityDegradationReason =
  | "STALE_INPUT"
  | "MISSING_INPUT"
  | "SIMULATED_PROVIDER_DATA"
  | "PARTIAL_PROVIDER_AVAILABILITY"
  | "QUARANTINED_DATA"
  | "CONFLICTING_EVIDENCE";

export type CanonicalReliability = {
  band: ReliabilityBand;
  /** Every reason this reliability is below `HIGH` — empty only when `band === "HIGH"`. Never a single opaque score with no explanation. */
  degradedBy: ReliabilityDegradationReason[];
};
