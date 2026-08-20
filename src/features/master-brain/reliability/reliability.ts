import type {
  CanonicalReliability,
  ReliabilityBand,
  ReliabilityDegradationReason,
} from "@/features/master-brain/reliability/types";

/**
 * Master Brain — pure reliability derivation (§1.9). Rank-ordered: any
 * single degradation reason present drops the band at least one level;
 * `UNRELIABLE` requires at least two independent reasons, or a
 * `QUARANTINED_DATA`/`SIMULATED_PROVIDER_DATA` reason alone (a
 * simulated/quarantined input alone is enough to make something
 * unreliable, never just "moderate").
 */
const ALWAYS_UNRELIABLE: ReadonlySet<ReliabilityDegradationReason> = new Set([
  "SIMULATED_PROVIDER_DATA",
  "QUARANTINED_DATA",
]);

export function deriveReliability(
  degradedBy: ReliabilityDegradationReason[],
): CanonicalReliability {
  const unique = Array.from(new Set(degradedBy));

  let band: ReliabilityBand;
  if (unique.length === 0) {
    band = "HIGH";
  } else if (unique.some((reason) => ALWAYS_UNRELIABLE.has(reason)) || unique.length >= 3) {
    band = "UNRELIABLE";
  } else if (unique.length === 2) {
    band = "LOW";
  } else {
    band = "MODERATE";
  }

  return { band, degradedBy: unique };
}
