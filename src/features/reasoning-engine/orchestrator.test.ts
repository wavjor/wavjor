import { describe, expect, it } from "vitest";
import { runReasoning } from "@/features/reasoning-engine/orchestrator";
import { MAX_HYPOTHESIS_COUNT } from "@/features/reasoning-engine/cost-controller";
import type { ReasoningContextInput } from "@/features/reasoning-engine/context-builder";
import {
  buildCompressedMemoryContext,
  buildCompressedMemoryFact,
  buildContradiction,
  buildEvidenceItem,
  buildFamiliesForEvidence,
  buildReasoningFindingSummary,
  buildReasoningRequest,
  buildResearchHypothesis,
  buildResearchResult,
  FIXED_TIMESTAMP,
} from "@/features/reasoning-engine/test-fixtures";

function sequentialId(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `test-id-${n}`;
  };
}

function baseInput(overrides: Partial<ReasoningContextInput> = {}): ReasoningContextInput {
  return {
    request: buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "STANDARD" }),
    finding: buildReasoningFindingSummary(),
    researchResult: null,
    evidence: [],
    families: [],
    memory: buildCompressedMemoryContext({ facts: [] }),
    now: FIXED_TIMESTAMP,
    ...overrides,
  };
}

describe("runReasoning — no-context short circuit", () => {
  it("returns NO_REASONING_NEEDED when the request doesn't require reasoning", () => {
    const result = runReasoning(
      baseInput({
        request: buildReasoningRequest({ reasoningRequired: false, reasoningDepth: "NONE" }),
      }),
      { generateId: sequentialId() },
    );
    expect(result.mode).toBe("NO_REASONING_NEEDED");
    expect(result.status).toBe("NO_REASONING_NEEDED");
    expect(result.uncertainty.level).toBe("LOW");
    expect(result.confidence.tier).toBe("INSUFFICIENT");
  });

  it("returns INSUFFICIENT_EVIDENCE when there is no usable research or memory", () => {
    const result = runReasoning(baseInput(), { generateId: sequentialId() });
    expect(result.mode).toBe("INSUFFICIENT_CONTEXT");
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.primaryConclusion).toBeNull();
    expect(result.uncertainty.level).toBe("SEVERE");
  });
});

describe("runReasoning — full pipeline success", () => {
  it("produces a COMPLETED result with a real primary conclusion for a clean, well-supported hypothesis", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 85,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const researchResult = buildResearchResult({ hypotheses: [hypothesis] });
    const result = runReasoning(
      baseInput({
        researchResult,
        evidence,
        families: buildFamiliesForEvidence(["e1"]),
        finding: buildReasoningFindingSummary({ personalImpact: 70 }),
      }),
      { generateId: sequentialId() },
    );
    expect(result.mode).toBe("STANDARD");
    expect(result.status).toBe("COMPLETED");
    expect(result.primaryConclusion?.hypothesisId).toBe("h1");
    expect(result.confidence.tier).not.toBe("INSUFFICIENT");
    expect(result.materiality).toBe(70);
  });

  it("produces CONFLICTING_EVIDENCE when two well-supported hypotheses genuinely compete", () => {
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
    const researchResult = buildResearchResult({ hypotheses: [hypothesisA, hypothesisB] });
    const result = runReasoning(
      baseInput({ researchResult, evidence, families: buildFamiliesForEvidence(["e1", "e2"]) }),
      { generateId: sequentialId() },
    );
    expect(result.status).toBe("CONFLICTING_EVIDENCE");
    expect(result.primaryConclusion).toBeNull();
    expect(result.alternativeConclusions.every((c) => c.status === "COMPETING")).toBe(true);
  });

  it("reasons from memory alone (LIGHT mode) when research is unavailable but memory has facts", () => {
    const result = runReasoning(
      baseInput({
        request: buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "DEEP" }),
        memory: buildCompressedMemoryContext({
          facts: [buildCompressedMemoryFact({ text: "Related research already exists." })],
        }),
      }),
      { generateId: sequentialId() },
    );
    expect(result.mode).toBe("LIGHT");
    expect(result.memorySummary.priorResearchNoted).toBe(true);
  });
});

describe("runReasoning — PARTIAL and FAILED behavior", () => {
  it("returns FAILED with failureMetadata when the pipeline fails before any real output exists", () => {
    const researchResult = buildResearchResult({
      hypotheses: [buildResearchHypothesis({ hypothesisId: "h1" })],
    });
    const result = runReasoning(baseInput({ researchResult, evidence: [], families: [] }), {
      generateId: sequentialId(),
      compareHypothesesFn: () => {
        throw new Error("simulated compare failure");
      },
    });
    expect(result.status).toBe("FAILED");
    expect(result.failureMetadata).toEqual({ reason: "simulated compare failure" });
    expect(result.primaryConclusion).toBeNull();
  });

  it("returns PARTIAL, preserving real conclusions, when a later stage fails after Compare+Alternatives succeeded", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1"],
      confidence: 85,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const researchResult = buildResearchResult({ hypotheses: [hypothesis] });
    const result = runReasoning(
      baseInput({ researchResult, evidence, families: buildFamiliesForEvidence(["e1"]) }),
      {
        generateId: sequentialId(),
        buildScenariosFn: () => {
          throw new Error("simulated scenario failure");
        },
      },
    );
    expect(result.status).toBe("PARTIAL");
    expect(result.failureMetadata).toEqual({ reason: "simulated scenario failure" });
    // Real output from Compare+Alternatives is preserved, not discarded.
    expect(result.primaryConclusion?.hypothesisId).toBe("h1");
    expect(result.scenarios).toEqual([]);
  });

  it("never throws out of runReasoning itself for any injected failure", () => {
    const researchResult = buildResearchResult({ hypotheses: [buildResearchHypothesis()] });
    expect(() =>
      runReasoning(baseInput({ researchResult }), {
        compareHypothesesFn: () => {
          throw new Error("boom");
        },
      }),
    ).not.toThrow();
  });
});

describe("runReasoning — determinism and non-mutation", () => {
  it("is deterministic across repeated runs given the same injected generateId", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
    });
    const evidence = [buildEvidenceItem({ evidenceId: "e1" })];
    const researchResult = buildResearchResult({ hypotheses: [hypothesis] });
    const input = baseInput({
      researchResult,
      evidence,
      families: buildFamiliesForEvidence(["e1"]),
    });
    const options = { generateId: () => "fixed-id" };
    expect(runReasoning(input, options)).toEqual(runReasoning(input, options));
  });

  it("never mutates the input request/finding/researchResult/evidence/families/memory", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
    });
    const contradiction = buildContradiction({ evidenceIds: ["e1", "e2"] });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1" }),
      buildEvidenceItem({ evidenceId: "e2" }),
    ];
    const researchResult = buildResearchResult({
      hypotheses: [hypothesis],
      contradictions: [contradiction],
    });
    const input = baseInput({
      researchResult,
      evidence,
      families: buildFamiliesForEvidence(["e1", "e2"]),
      memory: buildCompressedMemoryContext({ facts: [buildCompressedMemoryFact()] }),
    });
    const snapshot = JSON.parse(JSON.stringify(input));

    Object.freeze(input.request);
    Object.freeze(input.finding);
    Object.freeze(input.researchResult);
    Object.freeze(input.researchResult!.hypotheses);
    Object.freeze(input.researchResult!.contradictions);
    Object.freeze(input.evidence);
    Object.freeze(input.families);
    Object.freeze(input.memory);
    Object.freeze(input.memory.facts);

    expect(() => runReasoning(input, { generateId: sequentialId() })).not.toThrow();
    expect(JSON.parse(JSON.stringify(input))).toEqual(snapshot);
  });
});

describe("runReasoning — cost gate (Phase 4B)", () => {
  it("returns a valid FAILED result, never throwing, when tokenBudgetClass is ZERO", () => {
    const researchResult = buildResearchResult({ hypotheses: [buildResearchHypothesis()] });
    const result = runReasoning(
      baseInput({
        request: buildReasoningRequest({
          reasoningRequired: true,
          reasoningDepth: "STANDARD",
          tokenBudgetClass: "ZERO",
        }),
        researchResult,
      }),
      { generateId: sequentialId() },
    );
    expect(result.status).toBe("FAILED");
    expect(result.failureMetadata?.reason).toMatch(/ZERO/i);
    expect(result.primaryConclusion).toBeNull();
  });

  it("never runs Compare when the cost gate rejects", () => {
    const researchResult = buildResearchResult({ hypotheses: [buildResearchHypothesis()] });
    let called = false;
    runReasoning(
      baseInput({
        request: buildReasoningRequest({ reasoningRequired: true, tokenBudgetClass: "ZERO" }),
        researchResult,
      }),
      {
        compareHypothesesFn: () => {
          called = true;
          return [];
        },
      },
    );
    expect(called).toBe(false);
  });

  it("allows LOW/STANDARD/HIGH budgets through to the real pipeline", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
      confidence: 85,
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "e1", directness: "direct", sourceTier: "primary" }),
    ];
    const researchResult = buildResearchResult({ hypotheses: [hypothesis] });
    const result = runReasoning(
      baseInput({
        request: buildReasoningRequest({ reasoningRequired: true, tokenBudgetClass: "LOW" }),
        researchResult,
        evidence,
        families: buildFamiliesForEvidence(["e1"]),
      }),
      { generateId: sequentialId() },
    );
    expect(result.status).toBe("COMPLETED");
  });
});

describe("runReasoning — mandatory hypothesis ceiling (Phase 4B)", () => {
  it("bounds the hypotheses passed into Compare to MAX_HYPOTHESIS_COUNT", () => {
    const hypotheses = Array.from({ length: 10 }, (_, i) =>
      buildResearchHypothesis({ hypothesisId: `h${i}`, supportingEvidenceIds: [`e${i}`] }),
    );
    const researchResult = buildResearchResult({ hypotheses });
    let receivedCount = 0;
    runReasoning(baseInput({ researchResult }), {
      compareHypothesesFn: (input) => {
        receivedCount = input.hypotheses.length;
        return [];
      },
    });
    expect(receivedCount).toBe(MAX_HYPOTHESIS_COUNT);
  });

  it("never reorders — the bounded prefix matches the original order", () => {
    const hypotheses = Array.from({ length: 8 }, (_, i) =>
      buildResearchHypothesis({ hypothesisId: `h${i}`, supportingEvidenceIds: [`e${i}`] }),
    );
    const researchResult = buildResearchResult({ hypotheses });
    let receivedIds: string[] = [];
    runReasoning(baseInput({ researchResult }), {
      compareHypothesesFn: (input) => {
        receivedIds = input.hypotheses.map((h) => h.hypothesisId);
        return [];
      },
    });
    expect(receivedIds).toEqual(
      hypotheses.slice(0, MAX_HYPOTHESIS_COUNT).map((h) => h.hypothesisId),
    );
  });
});
