import { describe, expect, it } from "vitest";
import { compareHypotheses } from "@/features/reasoning-engine/hypothesis-comparison";
import {
  buildContradiction,
  buildEvidenceItem,
  buildFamiliesForEvidence,
  buildResearchHypothesis,
  FIXED_TIMESTAMP,
} from "@/features/reasoning-engine/test-fixtures";
import type { ResearchHypothesis } from "@/features/research-engine/types";

describe("compareHypotheses — hypothesis status branches", () => {
  it("returns SUPPORTED for a high-confidence, well-evidenced, uncontested hypothesis", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 80,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.status).toBe("SUPPORTED");
  });

  it("returns PLAUSIBLE for a mid-confidence hypothesis", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 50,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.status).toBe("PLAUSIBLE");
  });

  it("returns WEAK for a low-confidence hypothesis", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 20,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.status).toBe("WEAK");
  });

  it("returns REJECTED when conflicting family support outweighs supporting family support", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
      conflictingEvidenceIds: ["e2", "e3"],
      confidence: 80,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1" }),
      buildEvidenceItem({ evidenceId: "e2" }),
      buildEvidenceItem({ evidenceId: "e3" }),
    ];
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1", "e2", "e3"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.status).toBe("REJECTED");
  });

  it("returns REJECTED when a SEVERE contradiction touches the hypothesis", () => {
    const hypothesisA = buildResearchHypothesis({
      hypothesisId: "ha",
      supportingEvidenceIds: ["e1"],
      confidence: 80,
    });
    const hypothesisB = buildResearchHypothesis({
      hypothesisId: "hb",
      supportingEvidenceIds: ["e2"],
      confidence: 80,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1" }),
      buildEvidenceItem({ evidenceId: "e2" }),
    ];
    const contradiction = buildContradiction({ kind: "direct", evidenceIds: ["e1", "e2"] });
    const results = compareHypotheses({
      hypotheses: [hypothesisA, hypothesisB],
      evidence,
      families: buildFamiliesForEvidence(["e1", "e2"]),
      contradictions: [contradiction],
      now: FIXED_TIMESTAMP,
    });
    expect(results.every((r) => r.status === "REJECTED")).toBe(true);
  });

  it("returns UNRESOLVED when there is no real supporting evidence at all", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "unexplained-movement",
      supportingEvidenceIds: [],
      confidence: 0,
    });
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence: [],
      families: [],
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.status).toBe("UNRESOLVED");
  });

  it("returns UNRESOLVED when the causal tier collapses to INSUFFICIENT_EVIDENCE even with real support", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 80,
    });
    const evidence = [buildEvidenceItem({ evidenceId: "e1", sourceClass: "social-weak-signal" })];
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.causalLanguageTier).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.status).toBe("UNRESOLVED");
  });
});

describe("compareHypotheses — competing hypothesis relabeling", () => {
  it("relabels two independently SUPPORTED/PLAUSIBLE hypotheses as COMPETING, never picking a winner", () => {
    const hypothesisA = buildResearchHypothesis({
      hypothesisId: "ha",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 80,
    });
    const hypothesisB = buildResearchHypothesis({
      hypothesisId: "hb",
      category: "earnings-related-event",
      supportingEvidenceIds: ["e2"],
      confidence: 50,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
      buildEvidenceItem({ evidenceId: "e2", directness: "direct", sourceTier: "primary" }),
    ];
    const results = compareHypotheses({
      hypotheses: [hypothesisA, hypothesisB],
      evidence,
      families: buildFamiliesForEvidence(["e1", "e2"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(results.map((r) => r.status)).toEqual(["COMPETING", "COMPETING"]);
  });

  it("never relabels a REJECTED/WEAK/UNRESOLVED hypothesis as COMPETING", () => {
    const strong = buildResearchHypothesis({
      hypothesisId: "h-strong",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 80,
    });
    const other = buildResearchHypothesis({
      hypothesisId: "h-strong-2",
      category: "earnings-related-event",
      supportingEvidenceIds: ["e2"],
      confidence: 80,
    });
    const weak = buildResearchHypothesis({
      hypothesisId: "h-weak",
      category: "macro-event",
      supportingEvidenceIds: ["e3"],
      confidence: 10,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
      buildEvidenceItem({ evidenceId: "e2", directness: "direct", sourceTier: "primary" }),
      buildEvidenceItem({ evidenceId: "e3", directness: "direct", sourceTier: "primary" }),
    ];
    const results = compareHypotheses({
      hypotheses: [strong, other, weak],
      evidence,
      families: buildFamiliesForEvidence(["e1", "e2", "e3"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    const byId = new Map(results.map((r) => [r.hypothesisId, r]));
    expect(byId.get("h-strong")!.status).toBe("COMPETING");
    expect(byId.get("h-strong-2")!.status).toBe("COMPETING");
    expect(byId.get("h-weak")!.status).toBe("WEAK");
  });

  it("does not relabel a single SUPPORTED hypothesis as COMPETING", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 80,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.status).toBe("SUPPORTED");
  });
});

describe("compareHypotheses — stale evidence and mixed time horizons", () => {
  it("propagates STALE freshness through to the hypothesis-level field and caps its causal tier", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 90,
    });
    const staleEvidence = buildEvidenceItem({
      evidenceId: "e1",
      publishedAt: "2020-01-01T00:00:00.000Z",
      directness: "direct",
      sourceTier: "primary",
    });
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence: [staleEvidence],
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.freshness).toBe("STALE");
    expect(result.causalLanguageTier).toBe("MAY_BE_RELATED_TO");
    expect(result.causalReasons).toContain("stale-evidence");
  });

  it("flags timeHorizonMismatch when supporting evidence spans multiple horizon buckets", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e-fresh", "e-old"],
      confidence: 80,
    });
    const now = "2026-01-11T00:00:00.000Z"; // 10 days after FIXED_TIMESTAMP
    const fresh = buildEvidenceItem({
      evidenceId: "e-fresh",
      publishedAt: "2026-01-10T00:00:00.000Z",
    }); // age 1
    const old = buildEvidenceItem({ evidenceId: "e-old", publishedAt: FIXED_TIMESTAMP }); // age 10
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence: [fresh, old],
      families: buildFamiliesForEvidence(["e-fresh", "e-old"]),
      contradictions: [],
      now,
    });
    expect(result.timeHorizonMismatch).toBe(true);
  });
});

describe("compareHypotheses — determinism and non-mutation", () => {
  it("preserves input hypothesis order in the output", () => {
    const hypotheses = ["h3", "h1", "h2"].map((id) =>
      buildResearchHypothesis({ hypothesisId: id, supportingEvidenceIds: [] }),
    );
    const results = compareHypotheses({
      hypotheses,
      evidence: [],
      families: [],
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(results.map((r) => r.hypothesisId)).toEqual(["h3", "h1", "h2"]);
  });

  it("returns [] for an empty hypothesis list", () => {
    expect(
      compareHypotheses({
        hypotheses: [],
        evidence: [],
        families: [],
        contradictions: [],
        now: FIXED_TIMESTAMP,
      }),
    ).toEqual([]);
  });

  it("is deterministic across repeated calls with the same input", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
    });
    const evidence = [buildEvidenceItem({ evidenceId: "e1" })];
    const input = {
      hypotheses: [hypothesis],
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    };
    expect(compareHypotheses(input)).toEqual(compareHypotheses(input));
  });

  it("never mutates the input hypotheses array, its objects, or their array fields", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
      conflictingEvidenceIds: ["e2"],
      missingEvidenceTypes: ["news"],
    });
    const snapshot = JSON.parse(JSON.stringify(hypothesis));
    Object.freeze(hypothesis.supportingEvidenceIds);
    Object.freeze(hypothesis.conflictingEvidenceIds);
    Object.freeze(hypothesis.missingEvidenceTypes);
    const frozenHypothesis = Object.freeze(hypothesis);
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1" }),
      buildEvidenceItem({ evidenceId: "e2" }),
    ];
    const frozenHypotheses = Object.freeze([frozenHypothesis]);

    expect(() =>
      compareHypotheses({
        hypotheses: frozenHypotheses as ResearchHypothesis[],
        evidence,
        families: buildFamiliesForEvidence(["e1", "e2"]),
        contradictions: [],
        now: FIXED_TIMESTAMP,
      }),
    ).not.toThrow();

    expect(JSON.parse(JSON.stringify(frozenHypothesis))).toEqual(snapshot);
  });

  it("returns a ReasoningHypothesis whose array fields are new arrays, not references to the input's", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
    });
    const [result] = compareHypotheses({
      hypotheses: [hypothesis],
      evidence: [buildEvidenceItem({ evidenceId: "e1" })],
      families: buildFamiliesForEvidence(["e1"]),
      contradictions: [],
      now: FIXED_TIMESTAMP,
    });
    expect(result.supportingEvidenceIds).not.toBe(hypothesis.supportingEvidenceIds);
    expect(result.supportingEvidenceIds).toEqual(hypothesis.supportingEvidenceIds);
  });
});
