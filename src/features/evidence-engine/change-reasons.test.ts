import { describe, expect, it } from "vitest";
import { buildChangeReasons } from "@/features/evidence-engine/change-reasons";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";

describe("buildChangeReasons", () => {
  it("returns an empty array when there is no previous snapshot", () => {
    const current = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" }),
    ]);
    const reasons = buildChangeReasons({
      previousFamilyStates: null,
      currentFamilyStates: current,
      previousAgreementScore: null,
      currentAgreementScore: 80,
      previousSeverity: null,
      currentSeverity: "NONE",
    });
    expect(reasons).toEqual([]);
  });

  it("reports a family flipping from SUPPORTIVE to CONTRADICTORY", () => {
    const previous = computeFamilyStates([
      buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const current = computeFamilyStates([
      buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const reasons = buildChangeReasons({
      previousFamilyStates: previous,
      currentFamilyStates: current,
      previousAgreementScore: 80,
      currentAgreementScore: 40,
      previousSeverity: "NONE",
      currentSeverity: "STRONG",
    });
    expect(reasons.some((reason) => reason.includes("relative strength") && reason.includes("contradictory"))).toBe(true);
  });

  it("reports a family aging out of support without calling it a contradiction", () => {
    const previous = computeFamilyStates([
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const current = computeFamilyStates([
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" }, freshness: "EXPIRED" }),
    ]);
    const reasons = buildChangeReasons({
      previousFamilyStates: previous,
      currentFamilyStates: current,
      previousAgreementScore: 80,
      currentAgreementScore: 60,
      previousSeverity: "NONE",
      currentSeverity: "NONE",
    });
    expect(reasons.some((reason) => reason.includes("aged out"))).toBe(true);
    expect(reasons.some((reason) => reason.toLowerCase().includes("contradict"))).toBe(false);
  });

  it("reports an agreement score change when the delta is material", () => {
    const previous = computeFamilyStates([]);
    const current = computeFamilyStates([]);
    const reasons = buildChangeReasons({
      previousFamilyStates: previous,
      currentFamilyStates: current,
      previousAgreementScore: 88,
      currentAgreementScore: 54,
      previousSeverity: "NONE",
      currentSeverity: "NONE",
    });
    expect(reasons.some((reason) => reason.includes("agreement fell from 88 to 54"))).toBe(true);
  });

  it("reports a contradiction severity change", () => {
    const previous = computeFamilyStates([]);
    const current = computeFamilyStates([]);
    const reasons = buildChangeReasons({
      previousFamilyStates: previous,
      currentFamilyStates: current,
      previousAgreementScore: 70,
      currentAgreementScore: 65,
      previousSeverity: "MINOR",
      currentSeverity: "STRONG",
    });
    expect(reasons.some((reason) => reason.includes("contradiction severity changed from MINOR to STRONG"))).toBe(true);
  });

  it("never mentions PORTFOLIO_PERSONAL in family-level reasons (objective/personal separation)", () => {
    const previous = computeFamilyStates([
      buildEvidenceItem({ family: "PORTFOLIO_PERSONAL", direction: "SUPPORTIVE" }),
    ]);
    const current = computeFamilyStates([
      buildEvidenceItem({ family: "PORTFOLIO_PERSONAL", direction: "CONTRADICTORY" }),
    ]);
    const reasons = buildChangeReasons({
      previousFamilyStates: previous,
      currentFamilyStates: current,
      previousAgreementScore: 70,
      currentAgreementScore: 70,
      previousSeverity: "NONE",
      currentSeverity: "NONE",
    });
    expect(reasons.some((reason) => reason.toLowerCase().includes("personal"))).toBe(false);
  });
});
