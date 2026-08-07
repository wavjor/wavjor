import { describe, expect, it } from "vitest";
import { computeAdvancedResearchConfidence } from "@/features/research-engine/confidence";
import {
  buildEvidenceItem,
  buildSourceQualityAssessment,
} from "@/features/research-engine/test-fixtures";
import type { MissingEvidenceType } from "@/features/intelligence-engine/brain/types";

const NO_REQUIRED: MissingEvidenceType[] = [];

describe("computeAdvancedResearchConfidence", () => {
  it("is INSUFFICIENT with a null score for zero evidence", () => {
    const result = computeAdvancedResearchConfidence({
      evidence: [],
      qualityAssessments: [],
      requiredEvidenceTypes: NO_REQUIRED,
    });
    expect(result.tier).toBe("INSUFFICIENT");
    expect(result.score).toBeNull();
    expect(result.factors.evidenceCount).toBe(0);
  });

  it("is INSUFFICIENT with a null score when only non-evidentiary (MOCK/FALLBACK) evidence exists — the Critical Data Integrity Rule", () => {
    const evidence = [
      buildEvidenceItem({ provenanceStatus: "MOCK" }),
      buildEvidenceItem({ provenanceStatus: "FALLBACK" }),
    ];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [],
      requiredEvidenceTypes: NO_REQUIRED,
    });
    expect(result.tier).toBe("INSUFFICIENT");
    expect(result.score).toBeNull();
  });

  it("filters non-evidentiary evidence out of every factor count", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "real", provenanceStatus: "LIVE" }),
      buildEvidenceItem({ evidenceId: "mock", provenanceStatus: "MOCK" }),
    ];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "real" })],
      requiredEvidenceTypes: NO_REQUIRED,
    });
    expect(result.factors.evidenceCount).toBe(1);
  });

  it("requires both a strong score AND >=2 independent sources for HIGH — one great source is never enough", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "solo", sourceTier: "primary", provenanceStatus: "LIVE" }),
    ];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [
        buildSourceQualityAssessment({ evidenceId: "solo", compositeScore: 100 }),
      ],
      requiredEvidenceTypes: NO_REQUIRED,
      verificationResults: [{ evidenceId: "solo", checks: {}, overallStatus: "verified" }],
    });
    expect(result.factors.independentSourceCount).toBe(1);
    expect(result.tier).not.toBe("HIGH");
  });

  it("reaches HIGH with strong quality, primary evidence, and multiple independent sources", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "a", sourceTier: "primary", provenanceStatus: "LIVE" }),
      buildEvidenceItem({ evidenceId: "b", provenanceStatus: "LIVE" }),
      buildEvidenceItem({ evidenceId: "c", provenanceStatus: "LIVE" }),
    ];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [
        buildSourceQualityAssessment({ evidenceId: "a", compositeScore: 95 }),
        buildSourceQualityAssessment({ evidenceId: "b", compositeScore: 90 }),
        buildSourceQualityAssessment({ evidenceId: "c", compositeScore: 90 }),
      ],
      requiredEvidenceTypes: NO_REQUIRED,
      verificationResults: [
        { evidenceId: "a", checks: {}, overallStatus: "verified" },
        { evidenceId: "b", checks: {}, overallStatus: "verified" },
        { evidenceId: "c", checks: {}, overallStatus: "verified" },
      ],
    });
    expect(result.tier).toBe("HIGH");
    expect(result.score).not.toBeNull();
    expect(result.score as number).toBeGreaterThanOrEqual(75);
  });

  it("penalizes missing required evidence types, even with otherwise-strong evidence", () => {
    // evidenceType "other" deliberately covers neither required type, so
    // both "news" and "macro" are genuinely missing.
    const evidence = [
      buildEvidenceItem({
        evidenceId: "a",
        sourceTier: "primary",
        provenanceStatus: "LIVE",
        evidenceType: "other",
      }),
    ];
    const strong = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a", compositeScore: 95 })],
      requiredEvidenceTypes: NO_REQUIRED,
    });
    const withMissingType = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a", compositeScore: 95 })],
      requiredEvidenceTypes: ["news", "macro"],
    });
    expect(withMissingType.factors.missingRequiredEvidenceCount).toBe(2);
    expect(withMissingType.score as number).toBeLessThan(strong.score as number);
  });

  it("penalizes failed verification even for evidentiary evidence", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", provenanceStatus: "LIVE" })];
    const verified = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a" })],
      requiredEvidenceTypes: NO_REQUIRED,
      verificationResults: [{ evidenceId: "a", checks: {}, overallStatus: "verified" }],
    });
    const failed = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a" })],
      requiredEvidenceTypes: NO_REQUIRED,
      verificationResults: [{ evidenceId: "a", checks: {}, overallStatus: "failed" }],
    });
    expect(failed.score as number).toBeLessThan(verified.score as number);
  });

  it("independentSourceCount reflects deduplicated families, not raw evidentiary count", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "a", provenanceStatus: "LIVE" }),
      buildEvidenceItem({ evidenceId: "b", provenanceStatus: "LIVE" }),
    ];
    const families = [
      {
        familyId: "family:a",
        canonicalEvidenceId: "a",
        memberEvidenceIds: ["a", "b"],
        reason: "identical-fingerprint" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [
        buildSourceQualityAssessment({ evidenceId: "a" }),
        buildSourceQualityAssessment({ evidenceId: "b" }),
      ],
      requiredEvidenceTypes: NO_REQUIRED,
      families,
    });
    expect(result.factors.independentSourceCount).toBe(1);
  });

  it("averageQualityScore falls back to a neutral 50 for evidence with no matching assessment", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "unassessed", provenanceStatus: "LIVE" })];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [],
      requiredEvidenceTypes: NO_REQUIRED,
    });
    expect(result.factors.averageQualityScore).toBe(50);
  });

  it("score never leaves the 0-100 range even under maximum penalties", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", provenanceStatus: "LIVE" })];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a", compositeScore: 0 })],
      requiredEvidenceTypes: ["news", "macro", "earnings-event", "sector-breadth"],
      verificationResults: [{ evidenceId: "a", checks: {}, overallStatus: "failed" }],
    });
    expect(result.score as number).toBeGreaterThanOrEqual(0);
    expect(result.score as number).toBeLessThanOrEqual(100);
  });

  it("is deterministic — the same input always produces the same confidence", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", provenanceStatus: "LIVE" })];
    const input = {
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a" })],
      requiredEvidenceTypes: NO_REQUIRED,
    };
    expect(computeAdvancedResearchConfidence(input)).toEqual(
      computeAdvancedResearchConfidence(input),
    );
  });

  it("never computes a score from an LLM self-report — score is absent only for INSUFFICIENT, otherwise always factor-derived", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", provenanceStatus: "LIVE" })];
    const result = computeAdvancedResearchConfidence({
      evidence,
      qualityAssessments: [buildSourceQualityAssessment({ evidenceId: "a" })],
      requiredEvidenceTypes: NO_REQUIRED,
    });
    expect(typeof result.score).toBe("number");
  });
});
