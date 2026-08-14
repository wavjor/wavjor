import { describe, expect, it } from "vitest";
import { computeEvidenceAgreement } from "@/features/evidence-engine/agreement";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";

describe("computeEvidenceAgreement", () => {
  it("scores VERY_HIGH when every available family agrees SUPPORTIVE", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 75, band: "STRONG" } }),
      buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 70, band: "STRONG" } }),
    ]);
    const agreement = computeEvidenceAgreement(states, "SWING");
    expect(agreement.band).toBe("VERY_HIGH");
    expect(agreement.score).toBeGreaterThan(80);
  });

  it("scores VERY_LOW when every available family agrees CONTRADICTORY", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 75, band: "STRONG" } }),
    ]);
    const agreement = computeEvidenceAgreement(states, "SWING");
    expect(agreement.band).toBe("VERY_LOW");
  });

  it("scores MIXED/near-50 when supportive and contradictory families roughly balance", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const agreement = computeEvidenceAgreement(states, "UNKNOWN");
    expect(agreement.score).toBeGreaterThan(30);
    expect(agreement.score).toBeLessThan(70);
  });

  it("does not let 5 correlated momentum items inflate agreement beyond what 1 family should contribute", () => {
    const manyItemsOneFamily = computeFamilyStates(
      Array.from({ length: 5 }, () =>
        buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      ),
    );
    const oneItemOneFamily = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const many = computeEvidenceAgreement(manyItemsOneFamily, "SWING");
    const one = computeEvidenceAgreement(oneItemOneFamily, "SWING");
    expect(many.score).toBe(one.score);
    expect(many.supportingFamilies).toHaveLength(1);
  });

  it("keeps coverage and agreement conceptually separate: high coverage, low agreement", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 30, band: "WEAK" } }),
      buildEvidenceItem({ family: "MACRO", direction: "CONTRADICTORY", strength: { score: 30, band: "WEAK" } }),
    ]);
    const agreement = computeEvidenceAgreement(states, "UNKNOWN");
    // 4 independent families present (high coverage), but they disagree (not high agreement).
    const availableCount = states.filter((state) => state.dominantDirection !== "UNAVAILABLE").length;
    expect(availableCount).toBeGreaterThanOrEqual(4);
    expect(agreement.band).not.toBe("VERY_HIGH");
  });

  it("keeps coverage and agreement conceptually separate: low coverage, high agreement", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } }),
    ]);
    const agreement = computeEvidenceAgreement(states, "SWING");
    const availableCount = states.filter((state) => state.dominantDirection !== "UNAVAILABLE").length;
    expect(availableCount).toBe(1);
    expect(agreement.band === "HIGH" || agreement.band === "VERY_HIGH").toBe(true);
  });

  it("returns VERY_LOW with no directional families when everything is unavailable", () => {
    const states = computeFamilyStates([]);
    const agreement = computeEvidenceAgreement(states, "SWING");
    expect(agreement.score).toBe(0);
    expect(agreement.band).toBe("VERY_LOW");
  });

  it("never lets PORTFOLIO_PERSONAL evidence affect the agreement score (objective/personal separation)", () => {
    const withoutPersonal = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const withMismatchedPersonal = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "PORTFOLIO_PERSONAL", direction: "CONTRADICTORY", strength: { score: 90, band: "VERY_STRONG" } }),
    ]);
    const scoreWithout = computeEvidenceAgreement(withoutPersonal, "SWING").score;
    const scoreWith = computeEvidenceAgreement(withMismatchedPersonal, "SWING").score;
    expect(scoreWith).toBe(scoreWithout);
  });

  it("classifies a MIXED-dominance family separately from supportive/contradictory lists", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" } }),
      buildEvidenceItem({ family: "SECTOR_PEER", direction: "CONTRADICTORY", strength: { score: 50, band: "MODERATE" } }),
    ]);
    const agreement = computeEvidenceAgreement(states, "UNKNOWN");
    expect(agreement.mixedFamilies).toContain("SECTOR_PEER");
    expect(agreement.supportingFamilies).not.toContain("SECTOR_PEER");
    expect(agreement.contradictingFamilies).not.toContain("SECTOR_PEER");
  });
});
