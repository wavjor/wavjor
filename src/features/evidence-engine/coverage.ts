import { EVIDENCE_FAMILIES } from "@/features/evidence-engine/types";
import type { EvidenceCoverage, EvidenceFamily, EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 21/24/25 — structural coverage only. Counts
 * INDEPENDENT FAMILIES with evidence present, never raw item count (five
 * momentum-derived items would still count `PRICE_MOMENTUM` once). A family
 * is "supportive"/"contradictory" if it has AT LEAST ONE item of that
 * direction — a family can appear in more than one bucket (e.g. one
 * supportive and one contradictory item within `NEWS_CATALYST`), which is
 * itself useful structural information, not an error.
 *
 * Deliberately stops at structural counts (`independentFamilyCount`,
 * `supportiveItemCount`, `contradictoryItemCount`) — turning these into a
 * single final agreement/confidence number is explicitly V2.2's job (Phase
 * 24), not this function's.
 */
export function computeEvidenceCoverage(items: EvidenceItem[]): EvidenceCoverage {
  const familiesPresent = new Set<EvidenceFamily>();
  const supportiveFamilies = new Set<EvidenceFamily>();
  const contradictoryFamilies = new Set<EvidenceFamily>();
  const neutralFamilies = new Set<EvidenceFamily>();
  let supportiveItemCount = 0;
  let contradictoryItemCount = 0;

  for (const item of items) {
    familiesPresent.add(item.family);
    if (item.direction === "SUPPORTIVE") {
      supportiveFamilies.add(item.family);
      supportiveItemCount += 1;
    } else if (item.direction === "CONTRADICTORY") {
      contradictoryFamilies.add(item.family);
      contradictoryItemCount += 1;
    } else if (item.direction === "NEUTRAL") {
      neutralFamilies.add(item.family);
    }
  }

  const unavailableFamilies = EVIDENCE_FAMILIES.filter((family) => !familiesPresent.has(family));

  return {
    availableFamilies: Array.from(familiesPresent),
    supportiveFamilies: Array.from(supportiveFamilies),
    contradictoryFamilies: Array.from(contradictoryFamilies),
    neutralFamilies: Array.from(neutralFamilies),
    unavailableFamilies,
    independentFamilyCount: familiesPresent.size,
    supportiveItemCount,
    contradictoryItemCount,
  };
}
