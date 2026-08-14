import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import { horizonWeightFor } from "@/features/evidence-engine/horizon-weights";
import { MARKET_TRUTH_FAMILIES } from "@/features/evidence-engine/health-types";
import type { AgreementBand, EvidenceAgreement, EvidenceFamilyState } from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 4/5/6 — Evidence Agreement: "do the available
 * (market-truth) families point in the same direction?" Deliberately
 * DISTINCT from Coverage (`EvidenceCoverage.independentFamilyCount`, V2.1 —
 * "how many independent families do we have at all"). A bundle can have
 * high coverage and low agreement (lots of evidence, but conflicting) or
 * low coverage and high agreement (few families, but they agree) — both are
 * meaningful, neither substitutes for the other (Phase 6).
 *
 * Family CONTRIBUTION (Phase 5) is never a flat vote: each family's net
 * pull toward SUPPORTIVE/CONTRADICTORY is weighted by its own `confidence`
 * (reliability + freshness + active-evidence, from `family-state.ts`) and
 * its horizon relevance — a weak, stale, low-reliability family barely
 * moves the score; a strong, fresh, high-reliability, horizon-critical
 * family moves it a lot.
 */

const BAND_THRESHOLDS: { max: number; band: AgreementBand }[] = [
  { max: 20, band: "VERY_LOW" },
  { max: 40, band: "LOW" },
  { max: 60, band: "MIXED" },
  { max: 80, band: "HIGH" },
  { max: Infinity, band: "VERY_HIGH" },
];

function bandForScore(score: number): AgreementBand {
  return BAND_THRESHOLDS.find((entry) => score < entry.max)!.band;
}

export function computeEvidenceAgreement(
  familyStates: EvidenceFamilyState[],
  horizon: ThesisHorizon,
): EvidenceAgreement {
  const marketStates = familyStates.filter((state) => MARKET_TRUTH_FAMILIES.includes(state.family));

  const supportingFamilies = marketStates
    .filter((state) => state.dominantDirection === "SUPPORTIVE")
    .map((state) => state.family);
  const contradictingFamilies = marketStates
    .filter((state) => state.dominantDirection === "CONTRADICTORY")
    .map((state) => state.family);
  const mixedFamilies = marketStates
    .filter((state) => state.dominantDirection === "MIXED")
    .map((state) => state.family);
  const neutralFamilies = marketStates
    .filter((state) => state.dominantDirection === "NEUTRAL")
    .map((state) => state.family);
  const unavailableFamilies = marketStates
    .filter((state) => state.dominantDirection === "UNAVAILABLE")
    .map((state) => state.family);

  const reasonCodes: string[] = [];

  // Directional families only (SUPPORTIVE/CONTRADICTORY/MIXED) participate
  // in the weighted vote — NEUTRAL/UNAVAILABLE families contribute no
  // opinion in either direction (Phase 21: missing data is never
  // contradiction, and it must not manufacture false agreement either).
  let totalWeight = 0;
  let netWeight = 0;
  for (const state of marketStates) {
    if (state.dominantDirection === "NEUTRAL" || state.dominantDirection === "UNAVAILABLE") continue;
    const weight = (state.confidence / 100) * horizonWeightFor(state.family, horizon);
    totalWeight += weight;
    if (state.dominantDirection === "SUPPORTIVE") netWeight += weight;
    else if (state.dominantDirection === "CONTRADICTORY") netWeight -= weight;
    // MIXED contributes to totalWeight (dilutes toward 50) but no net direction.
  }

  if (totalWeight === 0) {
    reasonCodes.push("agreement:no-directional-evidence-available");
    return {
      score: 0,
      band: "VERY_LOW",
      supportingFamilies,
      contradictingFamilies,
      mixedFamilies,
      neutralFamilies,
      unavailableFamilies,
      reasonCodes,
    };
  }

  const netRatio = netWeight / totalWeight; // -1..1
  const score = Math.round(((netRatio + 1) / 2) * 100);

  reasonCodes.push(`agreement:supporting-families=${supportingFamilies.length}`);
  reasonCodes.push(`agreement:contradicting-families=${contradictingFamilies.length}`);
  if (mixedFamilies.length > 0) reasonCodes.push(`agreement:mixed-families=${mixedFamilies.length}`);

  return {
    score,
    band: bandForScore(score),
    supportingFamilies,
    contradictingFamilies,
    mixedFamilies,
    neutralFamilies,
    unavailableFamilies,
    reasonCodes,
  };
}
