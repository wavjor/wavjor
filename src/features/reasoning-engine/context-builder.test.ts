import { describe, expect, it } from "vitest";
import { buildReasoningContext, resolveMode } from "@/features/reasoning-engine/context-builder";
import {
  buildCompressedMemoryContext,
  buildCompressedMemoryFact,
  buildReasoningFindingSummary,
  buildReasoningRequest,
  buildResearchHypothesis,
  buildResearchResult,
  FIXED_TIMESTAMP,
} from "@/features/reasoning-engine/test-fixtures";
import type { ReasoningDepth } from "@/features/intelligence-engine/brain/types";

describe("resolveMode — every ReasoningMode", () => {
  it("resolves NO_REASONING_NEEDED when reasoningRequired is false, regardless of context", () => {
    const request = buildReasoningRequest({ reasoningRequired: false, reasoningDepth: "NONE" });
    expect(resolveMode(request, true, true)).toBe("NO_REASONING_NEEDED");
    expect(resolveMode(request, false, false)).toBe("NO_REASONING_NEEDED");
  });

  it("resolves INSUFFICIENT_CONTEXT when neither research nor memory is usable", () => {
    const request = buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "DEEP" });
    expect(resolveMode(request, false, false)).toBe("INSUFFICIENT_CONTEXT");
  });

  it("resolves LIGHT when only memory is usable, regardless of requested depth", () => {
    const light = buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "LIGHT" });
    const standard = buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "STANDARD" });
    const deep = buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "DEEP" });
    expect(resolveMode(light, false, true)).toBe("LIGHT");
    expect(resolveMode(standard, false, true)).toBe("LIGHT");
    expect(resolveMode(deep, false, true)).toBe("LIGHT");
  });

  it("passes through the requested depth unchanged when research is usable", () => {
    const depths: ReasoningDepth[] = ["LIGHT", "STANDARD", "DEEP"];
    for (const depth of depths) {
      const request = buildReasoningRequest({ reasoningRequired: true, reasoningDepth: depth });
      expect(resolveMode(request, true, false)).toBe(depth);
      expect(resolveMode(request, true, true)).toBe(depth);
    }
  });

  it("never upgrades a requested depth even when both research and memory are usable", () => {
    const request = buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "LIGHT" });
    expect(resolveMode(request, true, true)).toBe("LIGHT");
  });
});

describe("buildReasoningContext — no-context short circuit", () => {
  it("produces INSUFFICIENT_CONTEXT with empty hypotheses/contradictions when there is no research and no memory", () => {
    const context = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: null,
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    });
    expect(context.mode).toBe("INSUFFICIENT_CONTEXT");
    expect(context.hypotheses).toEqual([]);
    expect(context.contradictions).toEqual([]);
  });

  it("treats a FAILED research result as unusable", () => {
    const context = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({
        status: "FAILED",
        hypotheses: [buildResearchHypothesis()],
      }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    });
    expect(context.mode).toBe("INSUFFICIENT_CONTEXT");
  });

  it("treats a research result with no real hypotheses as unusable", () => {
    const context = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({ hypotheses: [] }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    });
    expect(context.mode).toBe("INSUFFICIENT_CONTEXT");
  });

  it("treats an expired research result as unusable (stale research cannot establish a current cause)", () => {
    const context = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({
        hypotheses: [buildResearchHypothesis()],
        expiresAt: "2020-01-01T00:00:00.000Z",
      }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    });
    expect(context.mode).toBe("INSUFFICIENT_CONTEXT");
  });

  it("falls back to LIGHT using memory alone when research is unusable but memory has facts", () => {
    const context = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "DEEP" }),
      finding: buildReasoningFindingSummary(),
      researchResult: null,
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [buildCompressedMemoryFact()] }),
      now: FIXED_TIMESTAMP,
    });
    expect(context.mode).toBe("LIGHT");
  });
});

describe("buildReasoningContext — usable research", () => {
  it("carries through hypotheses/contradictions/evidence/families when research is usable", () => {
    const hypothesis = buildResearchHypothesis();
    const context = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "STANDARD" }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({ hypotheses: [hypothesis] }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    });
    expect(context.mode).toBe("STANDARD");
    expect(context.hypotheses).toEqual([hypothesis]);
  });

  it("does not mutate the input request/finding/researchResult objects", () => {
    const input = {
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({ hypotheses: [buildResearchHypothesis()] }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    };
    const snapshot = JSON.parse(JSON.stringify(input));
    Object.freeze(input.request);
    Object.freeze(input.finding);
    Object.freeze(input.researchResult);
    expect(() => buildReasoningContext(input)).not.toThrow();
    expect(JSON.parse(JSON.stringify(input))).toEqual(snapshot);
  });

  it("is deterministic across repeated calls with the same input", () => {
    const input = {
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({ hypotheses: [buildResearchHypothesis()] }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    };
    expect(buildReasoningContext(input)).toEqual(buildReasoningContext(input));
  });
});
