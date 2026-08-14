import type { EvidenceCoverage } from "@/features/evidence-engine/types";
import type { RadarEvidenceQuality } from "@/features/radar-engine/types";

/**
 * Evidence Engine V2.1 Phase 26 — a compatibility PROOF, not a wiring change.
 * `decision-guidance/setup-quality.ts` is untouched by this task; it still
 * reads `RadarSituationRecord.evidenceQuality` (`RadarEvidenceQuality`,
 * produced by `radar-engine/evidence.ts`) exactly as before. This function
 * exists only to demonstrate that `EvidenceCoverage.independentFamilyCount`
 * — the new engine's own distinct-family count — is the same KIND of number
 * `RadarEvidenceQuality.familyCount` already is (a count of distinct
 * upstream evidence families among supporting evidence), so a future phase
 * COULD swap the source without changing Setup Quality's scoring formula
 * (`min(15, familyCount * 5)`, capped at 3 families) at all.
 *
 * Deliberately narrower than `coverage.independentFamilyCount`: Setup
 * Quality's existing formula only ever credits SUPPORTING families, so this
 * mirrors that by using `supportiveFamilies.length`, not the broader
 * "any evidence present" count.
 */
export function toRadarEvidenceQualityShape(coverage: EvidenceCoverage): Pick<RadarEvidenceQuality, "familyCount"> {
  return { familyCount: coverage.supportiveFamilies.length };
}
