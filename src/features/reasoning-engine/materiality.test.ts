import { describe, expect, it } from "vitest";
import { assessMateriality, computeMateriality } from "@/features/reasoning-engine/materiality";
import {
  buildReasoningFindingSummary,
  buildReasoningHypothesis,
} from "@/features/reasoning-engine/test-fixtures";
import type { ReasoningConclusion, ReasoningHypothesis } from "@/features/reasoning-engine/types";

function toConclusion(hypothesis: ReasoningHypothesis): ReasoningConclusion {
  return {
    hypothesisId: hypothesis.hypothesisId,
    category: hypothesis.category,
    statement: hypothesis.statement,
    causalLanguageTier: hypothesis.causalLanguageTier,
    status: hypothesis.status,
    evidenceIds: hypothesis.supportingEvidenceIds,
    contradictionIds: [],
  };
}

describe("computeMateriality — copy-only, no financial calculation", () => {
  it("copies personalImpact verbatim (rounded)", () => {
    expect(computeMateriality(buildReasoningFindingSummary({ personalImpact: 42 }))).toBe(42);
  });

  it("clamps below 0 up to 0", () => {
    expect(computeMateriality(buildReasoningFindingSummary({ personalImpact: -10 }))).toBe(0);
  });

  it("clamps above 100 down to 100", () => {
    expect(computeMateriality(buildReasoningFindingSummary({ personalImpact: 150 }))).toBe(100);
  });
});

describe("assessMateriality — reordering", () => {
  it("orders alternativeConclusions by descending underlying researchConfidence", () => {
    const low = buildReasoningHypothesis({ hypothesisId: "h-low", researchConfidence: 30 });
    const high = buildReasoningHypothesis({ hypothesisId: "h-high", researchConfidence: 90 });
    const result = assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 80 }),
      alternativeConclusions: [toConclusion(low), toConclusion(high)],
      hypothesesById: new Map([
        ["h-low", low],
        ["h-high", high],
      ]),
    });
    expect(result.orderedAlternativeConclusions.map((c) => c.hypothesisId)).toEqual([
      "h-high",
      "h-low",
    ]);
  });

  it("tie-breaks equal confidence by hypothesisId for determinism", () => {
    const a = buildReasoningHypothesis({ hypothesisId: "hb", researchConfidence: 50 });
    const b = buildReasoningHypothesis({ hypothesisId: "ha", researchConfidence: 50 });
    const result = assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 80 }),
      alternativeConclusions: [toConclusion(a), toConclusion(b)],
      hypothesesById: new Map([
        ["hb", a],
        ["ha", b],
      ]),
    });
    expect(result.orderedAlternativeConclusions.map((c) => c.hypothesisId)).toEqual(["ha", "hb"]);
  });

  it("preserves the same object references, only reordering", () => {
    const a = buildReasoningHypothesis({ hypothesisId: "ha", researchConfidence: 30 });
    const b = buildReasoningHypothesis({ hypothesisId: "hb", researchConfidence: 90 });
    const conclusionA = toConclusion(a);
    const conclusionB = toConclusion(b);
    const result = assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 80 }),
      alternativeConclusions: [conclusionA, conclusionB],
      hypothesesById: new Map([
        ["ha", a],
        ["hb", b],
      ]),
    });
    expect(result.orderedAlternativeConclusions[0]).toBe(conclusionB);
    expect(result.orderedAlternativeConclusions[1]).toBe(conclusionA);
  });
});

describe("assessMateriality — collapse suggestion by materiality floor", () => {
  it("suggests collapsing every alternative but the top one when materiality is low", () => {
    const top = buildReasoningHypothesis({ hypothesisId: "h-top", researchConfidence: 90 });
    const rest = buildReasoningHypothesis({ hypothesisId: "h-rest", researchConfidence: 40 });
    const result = assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 5 }),
      alternativeConclusions: [toConclusion(top), toConclusion(rest)],
      hypothesesById: new Map([
        ["h-top", top],
        ["h-rest", rest],
      ]),
    });
    expect(result.collapsedHypothesisIds).toEqual(["h-rest"]);
  });

  it("suggests nothing to collapse when materiality is at or above the floor", () => {
    const top = buildReasoningHypothesis({ hypothesisId: "h-top", researchConfidence: 90 });
    const rest = buildReasoningHypothesis({ hypothesisId: "h-rest", researchConfidence: 40 });
    const result = assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 80 }),
      alternativeConclusions: [toConclusion(top), toConclusion(rest)],
      hypothesesById: new Map([
        ["h-top", top],
        ["h-rest", rest],
      ]),
    });
    expect(result.collapsedHypothesisIds).toEqual([]);
  });
});

describe("assessMateriality — personalization never mutates facts", () => {
  it("never changes causalLanguageTier/status/contradictionSeverity on the underlying hypotheses across two different materiality inputs", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h1",
      causalLanguageTier: "LIKELY_CONTRIBUTED_TO",
      status: "PLAUSIBLE",
      contradictionSeverity: "MINOR",
    });
    const conclusion = toConclusion(hypothesis);
    const hypothesesById = new Map([["h1", hypothesis]]);

    assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 5 }),
      alternativeConclusions: [conclusion],
      hypothesesById,
    });
    assessMateriality({
      finding: buildReasoningFindingSummary({ personalImpact: 95 }),
      alternativeConclusions: [conclusion],
      hypothesesById,
    });

    expect(hypothesis.causalLanguageTier).toBe("LIKELY_CONTRIBUTED_TO");
    expect(hypothesis.status).toBe("PLAUSIBLE");
    expect(hypothesis.contradictionSeverity).toBe("MINOR");
    expect(conclusion.causalLanguageTier).toBe("LIKELY_CONTRIBUTED_TO");
    expect(conclusion.status).toBe("PLAUSIBLE");
  });

  it("never mutates the input arrays/objects even when frozen", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1" });
    const conclusion = toConclusion(hypothesis);
    const snapshot = JSON.parse(JSON.stringify({ hypothesis, conclusion }));
    Object.freeze(hypothesis);
    Object.freeze(conclusion);
    const input = {
      finding: buildReasoningFindingSummary({ personalImpact: 50 }),
      alternativeConclusions: Object.freeze([conclusion]) as ReasoningConclusion[],
      hypothesesById: new Map([["h1", hypothesis]]),
    };
    expect(() => assessMateriality(input)).not.toThrow();
    expect(JSON.parse(JSON.stringify({ hypothesis, conclusion }))).toEqual(snapshot);
  });
});

describe("assessMateriality — determinism", () => {
  it("is deterministic across repeated calls with the same input", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1" });
    const input = {
      finding: buildReasoningFindingSummary({ personalImpact: 50 }),
      alternativeConclusions: [toConclusion(hypothesis)],
      hypothesesById: new Map([["h1", hypothesis]]),
    };
    expect(assessMateriality(input)).toEqual(assessMateriality(input));
  });
});
