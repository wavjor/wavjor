import { describe, expect, it } from "vitest";
import {
  computeReasoningConfidence,
  computeUncertainty,
} from "@/features/reasoning-engine/confidence";
import { buildReasoningHypothesis } from "@/features/reasoning-engine/test-fixtures";
import type {
  ReasoningConclusion,
  ReasoningHypothesis,
  ReasoningMemorySummary,
} from "@/features/reasoning-engine/types";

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

const EMPTY_MEMORY: ReasoningMemorySummary = {
  facts: [],
  recurrenceNoted: false,
  priorResearchNoted: false,
  priorDismissalNoted: false,
};

describe("computeReasoningConfidence — tiers", () => {
  it("returns INSUFFICIENT with score null when there is no primary conclusion and no alternative", () => {
    const result = computeReasoningConfidence({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: new Map(),
      memory: EMPTY_MEMORY,
    });
    expect(result.tier).toBe("INSUFFICIENT");
    expect(result.score).toBeNull();
  });

  it("returns HIGH for a strong, uncontested primary conclusion", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h1",
      researchConfidence: 90,
      contradictionSeverity: "NONE",
    });
    const result = computeReasoningConfidence({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: EMPTY_MEMORY,
    });
    expect(result.tier).toBe("HIGH");
    expect(result.score).not.toBeNull();
  });

  it("returns MODERATE when a material contradiction or competition drags the score down", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h1",
      researchConfidence: 90,
      contradictionSeverity: "MATERIAL",
    });
    const result = computeReasoningConfidence({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: EMPTY_MEMORY,
    });
    expect(result.tier).toBe("MODERATE");
  });

  it("returns LOW when there is no primary but a real alternative exists", () => {
    const alt = buildReasoningHypothesis({
      hypothesisId: "h1",
      status: "WEAK",
      researchConfidence: 30,
    });
    const result = computeReasoningConfidence({
      primaryConclusion: null,
      alternativeConclusions: [toConclusion(alt)],
      hypothesesById: new Map([["h1", alt]]),
      memory: EMPTY_MEMORY,
    });
    expect(result.tier).toBe("LOW");
    expect(result.score).not.toBeNull();
  });

  it("every tier except INSUFFICIENT carries a non-null score", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1", researchConfidence: 50 });
    const result = computeReasoningConfidence({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: EMPTY_MEMORY,
    });
    expect(result.tier).not.toBe("INSUFFICIENT");
    expect(result.score).toEqual(expect.any(Number));
  });
});

describe("computeReasoningConfidence — memory no-boost boundary", () => {
  it("produces an identical score/tier regardless of memory corroboration", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1", researchConfidence: 70 });
    const withoutMemory = computeReasoningConfidence({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: EMPTY_MEMORY,
    });
    const withMemory = computeReasoningConfidence({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: {
        facts: ["Related research already exists."],
        recurrenceNoted: true,
        priorResearchNoted: true,
        priorDismissalNoted: false,
      },
    });
    expect(withMemory.score).toBe(withoutMemory.score);
    expect(withMemory.tier).toBe(withoutMemory.tier);
    // Only the display-only factor differs — never the score.
    expect(withMemory.factors.memoryCorroboration).toBe("PRESENT");
    expect(withoutMemory.factors.memoryCorroboration).toBe("NONE");
  });
});

describe("computeReasoningConfidence — never blends Research and Reasoning confidence into one number", () => {
  it("keeps researchConfidence as a distinct, unpenalized factor while score reflects Reasoning's own penalties", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h1",
      researchConfidence: 90,
      contradictionSeverity: "MATERIAL",
    });
    const result = computeReasoningConfidence({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: EMPTY_MEMORY,
    });
    expect(result.factors.primaryConclusionResearchConfidence).toBe(90);
    expect(result.score).not.toBe(90);
    expect(result.score!).toBeLessThan(90);
  });
});

describe("computeUncertainty — levels and reasons", () => {
  it("returns LOW with empty reasons when everything is clean", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h1",
      contradictionSeverity: "NONE",
    });
    const result = computeUncertainty({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
    });
    expect(result.level).toBe("LOW");
    expect(result.reasons).toEqual([]);
  });

  it("returns SEVERE with a non-empty reason when there is nothing at all", () => {
    const result = computeUncertainty({
      primaryConclusion: null,
      alternativeConclusions: [],
      hypothesesById: new Map(),
    });
    expect(result.level).toBe("SEVERE");
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it("returns HIGH with a non-empty reason when there are 2+ competing alternatives", () => {
    const a = buildReasoningHypothesis({ hypothesisId: "ha", status: "COMPETING" });
    const b = buildReasoningHypothesis({ hypothesisId: "hb", status: "COMPETING" });
    const result = computeUncertainty({
      primaryConclusion: null,
      alternativeConclusions: [toConclusion(a), toConclusion(b)],
      hypothesesById: new Map([
        ["ha", a],
        ["hb", b],
      ]),
    });
    expect(result.level).toBe("HIGH");
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it("returns MODERATE with a non-empty reason when missing evidence remains", () => {
    const hypothesis = buildReasoningHypothesis({
      hypothesisId: "h1",
      missingEvidenceTypes: ["macro"],
    });
    const result = computeUncertainty({
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
    });
    expect(result.level).toBe("MODERATE");
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.missingEvidence).toEqual(["macro"]);
  });

  it("always has a non-empty reasons list whenever level is not LOW", () => {
    const cases: Array<Parameters<typeof computeUncertainty>[0]> = [
      { primaryConclusion: null, alternativeConclusions: [], hypothesesById: new Map() },
      {
        primaryConclusion: null,
        alternativeConclusions: [
          toConclusion(buildReasoningHypothesis({ hypothesisId: "h1", status: "WEAK" })),
        ],
        hypothesesById: new Map([
          ["h1", buildReasoningHypothesis({ hypothesisId: "h1", status: "WEAK" })],
        ]),
      },
    ];
    for (const input of cases) {
      const result = computeUncertainty(input);
      if (result.level !== "LOW") {
        expect(result.reasons.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("determinism", () => {
  it("computeReasoningConfidence is deterministic across repeated calls", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1" });
    const input = {
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
      memory: EMPTY_MEMORY,
    };
    expect(computeReasoningConfidence(input)).toEqual(computeReasoningConfidence(input));
  });

  it("computeUncertainty is deterministic across repeated calls", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1" });
    const input = {
      primaryConclusion: toConclusion(hypothesis),
      alternativeConclusions: [],
      hypothesesById: new Map([["h1", hypothesis]]),
    };
    expect(computeUncertainty(input)).toEqual(computeUncertainty(input));
  });
});
