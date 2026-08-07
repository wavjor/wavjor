import { describe, expect, it } from "vitest";
import { partitionHypotheses } from "@/features/reasoning-engine/alternative-explanations";
import { interpretContradictions } from "@/features/reasoning-engine/contradiction-interpretation";
import {
  buildContradiction,
  buildReasoningHypothesis,
} from "@/features/reasoning-engine/test-fixtures";
import type { ResearchHypothesis } from "@/features/research-engine/types";

describe("partitionHypotheses — never force a primary conclusion", () => {
  it("returns a non-null primaryConclusion only for a SUPPORTED hypothesis", () => {
    const hypothesis = buildReasoningHypothesis({ status: "SUPPORTED" });
    const result = partitionHypotheses([hypothesis], [], []);
    expect(result.primaryConclusion?.hypothesisId).toBe(hypothesis.hypothesisId);
  });

  it("returns null primaryConclusion when the only hypothesis is PLAUSIBLE, never forcing it as primary", () => {
    const hypothesis = buildReasoningHypothesis({ status: "PLAUSIBLE" });
    const result = partitionHypotheses([hypothesis], [], []);
    expect(result.primaryConclusion).toBeNull();
    expect(result.alternativeConclusions.map((c) => c.hypothesisId)).toEqual([
      hypothesis.hypothesisId,
    ]);
  });

  it("returns null primaryConclusion when every hypothesis is COMPETING", () => {
    const hypotheses = [
      buildReasoningHypothesis({ hypothesisId: "h1", status: "COMPETING" }),
      buildReasoningHypothesis({ hypothesisId: "h2", status: "COMPETING" }),
    ];
    const result = partitionHypotheses(hypotheses, [], []);
    expect(result.primaryConclusion).toBeNull();
    expect(result.alternativeConclusions).toHaveLength(2);
  });

  it("returns null primaryConclusion when there are no hypotheses at all", () => {
    const result = partitionHypotheses([], [], []);
    expect(result.primaryConclusion).toBeNull();
    expect(result.alternativeConclusions).toEqual([]);
  });
});

describe("partitionHypotheses — preserving competing explanations, evidence, and contradiction ids", () => {
  it("preserves both sides of a competing set as distinct alternativeConclusions", () => {
    const hypotheses = [
      buildReasoningHypothesis({
        hypothesisId: "ha",
        status: "COMPETING",
        supportingEvidenceIds: ["e1"],
      }),
      buildReasoningHypothesis({
        hypothesisId: "hb",
        status: "COMPETING",
        supportingEvidenceIds: ["e2"],
      }),
    ];
    const result = partitionHypotheses(hypotheses, [], []);
    const ids = result.alternativeConclusions.map((c) => c.hypothesisId).sort();
    expect(ids).toEqual(["ha", "hb"]);
    expect(result.alternativeConclusions.find((c) => c.hypothesisId === "ha")!.evidenceIds).toEqual(
      ["e1"],
    );
    expect(result.alternativeConclusions.find((c) => c.hypothesisId === "hb")!.evidenceIds).toEqual(
      ["e2"],
    );
  });

  it("traces contradictionIds onto every conclusion the contradiction actually touches", () => {
    const hypothesisA = buildReasoningHypothesis({
      hypothesisId: "ha",
      status: "SUPPORTED",
      supportingEvidenceIds: ["e1"],
    });
    const researchHypothesisA: ResearchHypothesis = {
      hypothesisId: "ha",
      findingId: "f1",
      statement: "a",
      supportingEvidenceIds: ["e1"],
      conflictingEvidenceIds: [],
      missingEvidenceTypes: [],
      confidence: 80,
      status: "SUPPORTED",
      requiresResearch: false,
      category: "company-specific-event",
      provenance: { ruleId: "test", generatedAt: "2026-01-01T00:00:00.000Z" },
    };
    const contradiction = buildContradiction({
      contradictionId: "c1",
      kind: "scope-mismatch",
      evidenceIds: ["e1", "e2"],
    });
    const interpreted = interpretContradictions([contradiction], [researchHypothesisA]);
    const result = partitionHypotheses([hypothesisA], interpreted, []);
    expect(result.primaryConclusion!.contradictionIds).toEqual(["c1"]);
  });

  it("never mutates the input hypotheses array or its objects", () => {
    const hypothesis = buildReasoningHypothesis({ status: "SUPPORTED" });
    const snapshot = JSON.parse(JSON.stringify(hypothesis));
    Object.freeze(hypothesis.supportingEvidenceIds);
    const frozen = Object.freeze(hypothesis);
    expect(() => partitionHypotheses([frozen], [], [])).not.toThrow();
    expect(JSON.parse(JSON.stringify(frozen))).toEqual(snapshot);
  });
});

describe("partitionHypotheses — rejected/unresolved preservation", () => {
  it("keeps REJECTED hypotheses, never deletes them", () => {
    const hypothesis = buildReasoningHypothesis({ status: "REJECTED" });
    const result = partitionHypotheses([hypothesis], [], []);
    expect(result.rejectedConclusions.map((c) => c.hypothesisId)).toEqual([
      hypothesis.hypothesisId,
    ]);
    expect(result.alternativeConclusions).toEqual([]);
  });

  it("folds UNRESOLVED hypothesis statements into unresolvedQuestions", () => {
    const hypothesis = buildReasoningHypothesis({
      status: "UNRESOLVED",
      statement: "No explanatory evidence was found for this movement.",
    });
    const result = partitionHypotheses([hypothesis], [], []);
    expect(result.unresolvedQuestions).toContain(
      "No explanatory evidence was found for this movement.",
    );
  });

  it("merges the Brain's own pre-stated unresolvedQuestions with hypothesis-derived ones, deduplicated", () => {
    const hypothesis = buildReasoningHypothesis({ status: "UNRESOLVED", statement: "Question A" });
    const result = partitionHypotheses([hypothesis], [], ["Question A", "Question B"]);
    expect(result.unresolvedQuestions).toEqual(["Question A", "Question B"]);
  });

  it("preserves unresolvedQuestions even when reasoning otherwise completes successfully", () => {
    const supported = buildReasoningHypothesis({ hypothesisId: "h1", status: "SUPPORTED" });
    const result = partitionHypotheses([supported], [], ["An open question that still matters."]);
    expect(result.primaryConclusion).not.toBeNull();
    expect(result.unresolvedQuestions).toEqual(["An open question that still matters."]);
  });
});

describe("partitionHypotheses — determinism", () => {
  it("picks the same primary deterministically across repeated calls when multiple SUPPORTED exist defensively", () => {
    const hypotheses = [
      buildReasoningHypothesis({ hypothesisId: "hb", status: "SUPPORTED", researchConfidence: 90 }),
      buildReasoningHypothesis({ hypothesisId: "ha", status: "SUPPORTED", researchConfidence: 90 }),
    ];
    const first = partitionHypotheses(hypotheses, [], []);
    const second = partitionHypotheses(hypotheses, [], []);
    expect(first.primaryConclusion?.hypothesisId).toBe(second.primaryConclusion?.hypothesisId);
    // Equal confidence — tie-break is the lexicographically smaller hypothesisId.
    expect(first.primaryConclusion?.hypothesisId).toBe("ha");
  });

  it("is deterministic across repeated calls with the same input", () => {
    const hypotheses = [
      buildReasoningHypothesis({ status: "COMPETING" }),
      buildReasoningHypothesis({ status: "WEAK" }),
    ];
    expect(partitionHypotheses(hypotheses, [], [])).toEqual(
      partitionHypotheses(hypotheses, [], []),
    );
  });
});
