import { describe, expect, it } from "vitest";
import {
  isValidHypothesis,
  summarizeHypotheses,
} from "@/features/intelligence-engine/brain/hypothesis-layer";
import type { Hypothesis } from "@/features/intelligence-engine/brain/types";

function hyp(overrides: Partial<Hypothesis> & { hypothesisId: string }): Hypothesis {
  return {
    findingId: "f1",
    statement: "s",
    supportingEvidenceIds: [],
    conflictingEvidenceIds: [],
    missingEvidenceTypes: [],
    confidence: 80,
    status: "PROPOSED",
    requiresResearch: false,
    ...overrides,
  };
}

describe("isValidHypothesis", () => {
  it("rejects a SUPPORTED hypothesis with no supporting evidence", () => {
    expect(
      isValidHypothesis(hyp({ hypothesisId: "a", status: "SUPPORTED", supportingEvidenceIds: [] })),
    ).toBe(false);
  });

  it("accepts a SUPPORTED hypothesis with real supporting evidence", () => {
    expect(
      isValidHypothesis(
        hyp({ hypothesisId: "a", status: "SUPPORTED", supportingEvidenceIds: ["e1"] }),
      ),
    ).toBe(true);
  });

  it("accepts any non-SUPPORTED status regardless of evidence", () => {
    expect(
      isValidHypothesis(hyp({ hypothesisId: "a", status: "PROPOSED", supportingEvidenceIds: [] })),
    ).toBe(true);
  });
});

describe("summarizeHypotheses", () => {
  it("returns insufficient-evidence for an empty array — Phase 1's only real state", () => {
    expect(summarizeHypotheses([])).toEqual({ kind: "insufficient-evidence" });
  });

  it("returns insufficient-evidence when every hypothesis is rejected or weakened", () => {
    const hypotheses = [
      hyp({ hypothesisId: "a", status: "REJECTED" }),
      hyp({ hypothesisId: "b", status: "WEAKENED" }),
    ];
    expect(summarizeHypotheses(hypotheses)).toEqual({ kind: "insufficient-evidence" });
  });

  it("returns insufficient-evidence when the top confidence is below the supported floor", () => {
    const hypotheses = [hyp({ hypothesisId: "a", confidence: 60, supportingEvidenceIds: ["e1"] })];
    expect(summarizeHypotheses(hypotheses)).toEqual({ kind: "insufficient-evidence" });
  });

  it("returns strongly-supported for one clear, evidenced winner", () => {
    const hypotheses = [
      hyp({
        hypothesisId: "top",
        confidence: 90,
        status: "SUPPORTED",
        supportingEvidenceIds: ["e1"],
      }),
      hyp({ hypothesisId: "second", confidence: 50, supportingEvidenceIds: ["e2"] }),
    ];
    expect(summarizeHypotheses(hypotheses)).toEqual({
      kind: "strongly-supported",
      hypothesisId: "top",
    });
  });

  it("returns competing when the top two are within the competing confidence gap", () => {
    const hypotheses = [
      hyp({
        hypothesisId: "a",
        confidence: 85,
        status: "SUPPORTED",
        supportingEvidenceIds: ["e1"],
      }),
      hyp({
        hypothesisId: "b",
        confidence: 75,
        status: "SUPPORTED",
        supportingEvidenceIds: ["e2"],
      }),
    ];
    expect(summarizeHypotheses(hypotheses)).toEqual({
      kind: "competing",
      hypothesisIds: ["a", "b"],
    });
  });

  it("returns conflicting when a real evidence conflict exists across viable hypotheses", () => {
    const hypotheses = [
      hyp({
        hypothesisId: "a",
        confidence: 90,
        status: "SUPPORTED",
        supportingEvidenceIds: ["e1"],
        conflictingEvidenceIds: ["e2"],
      }),
      hyp({ hypothesisId: "b", confidence: 30, supportingEvidenceIds: ["e3"] }),
    ];
    expect(summarizeHypotheses(hypotheses)).toEqual({
      kind: "conflicting",
      hypothesisIds: ["a", "b"],
    });
  });

  it("this function can never be talked into premature certainty by an invalid SUPPORTED-with-no-evidence entry", () => {
    const hypotheses = [
      hyp({ hypothesisId: "a", confidence: 99, status: "SUPPORTED", supportingEvidenceIds: [] }),
    ];
    expect(summarizeHypotheses(hypotheses)).toEqual({ kind: "insufficient-evidence" });
  });
});
