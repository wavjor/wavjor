import { describe, expect, it } from "vitest";
import { buildCanonicalEvidenceView } from "@/features/master-brain/adapters/evidence-view-adapter";
import type { CanonicalEvidence } from "@/features/master-brain/evidence/types";

function buildEvidence(overrides: Partial<CanonicalEvidence> = {}): CanonicalEvidence {
  return {
    evidenceId: "e1",
    sourceRef: "src:1",
    semanticCategory: "PRICE_MOMENTUM",
    informationFamily: "MOMENTUM",
    provenanceClass: "MARKET",
    dedupGroupId: null,
    relationship: "SUPPORTS",
    reliability: "HIGH",
    effectiveAt: null,
    observedAt: "2026-08-19T10:00:00.000Z",
    isEvidentiary: true,
    ...overrides,
  };
}

describe("buildCanonicalEvidenceView", () => {
  it("groups evidence by relationship without blending items into a summary fact", () => {
    const support = buildEvidence({ evidenceId: "s1", relationship: "SUPPORTS" });
    const contradict = buildEvidence({ evidenceId: "c1", relationship: "CONTRADICTS" });
    const neutral = buildEvidence({ evidenceId: "n1", relationship: "NEUTRAL" });

    const view = buildCanonicalEvidenceView([support, contradict, neutral]);
    expect(view.supporting).toEqual([support]);
    expect(view.contradicting).toEqual([contradict]);
    expect(view.neutral).toEqual([neutral]);
  });

  it("surfaces distinct provenance classes and semantic categories using the canonical taxonomy, never a fourth one", () => {
    const view = buildCanonicalEvidenceView([
      buildEvidence({
        evidenceId: "e1",
        provenanceClass: "MARKET",
        semanticCategory: "PRICE_MOMENTUM",
      }),
      buildEvidence({
        evidenceId: "e2",
        provenanceClass: "COMPANY",
        semanticCategory: "FUNDAMENTAL",
      }),
    ]);
    expect(view.provenanceClasses).toEqual(["COMPANY", "MARKET"]);
    expect(view.semanticCategories).toEqual(["FUNDAMENTAL", "PRICE_MOMENTUM"]);
  });

  it("excludes items with an honestly-unknown semantic category rather than fabricating one", () => {
    const view = buildCanonicalEvidenceView([
      buildEvidence({ evidenceId: "e1", semanticCategory: null, informationFamily: null }),
    ]);
    expect(view.semanticCategories).toEqual([]);
  });

  it("reuses distinctInformationFamilies() rather than recomputing the evidence-independence grouping", () => {
    const rsi = buildEvidence({ evidenceId: "rsi", informationFamily: "MOMENTUM" });
    const macd = buildEvidence({ evidenceId: "macd", informationFamily: "MOMENTUM" });
    const view = buildCanonicalEvidenceView([rsi, macd]);
    expect(view.informationFamilies).toEqual(["MOMENTUM"]);
  });

  it("isFullyEvidentiary is true only when every item is genuinely live/non-simulated", () => {
    const allLive = buildCanonicalEvidenceView([
      buildEvidence({ evidenceId: "e1", isEvidentiary: true }),
      buildEvidence({ evidenceId: "e2", isEvidentiary: true }),
    ]);
    expect(allLive.isFullyEvidentiary).toBe(true);

    const oneSimulated = buildCanonicalEvidenceView([
      buildEvidence({ evidenceId: "e1", isEvidentiary: true }),
      buildEvidence({ evidenceId: "e2", isEvidentiary: false }),
    ]);
    expect(oneSimulated.isFullyEvidentiary).toBe(false);
  });

  it("is false with no evidence at all — never vacuously true", () => {
    expect(buildCanonicalEvidenceView([]).isFullyEvidentiary).toBe(false);
  });
});
