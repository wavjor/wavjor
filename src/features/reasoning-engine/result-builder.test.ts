import { describe, expect, it } from "vitest";
import {
  buildReasoningResult,
  deriveResultStatus,
  DETERMINISTIC_VERSION,
} from "@/features/reasoning-engine/result-builder";
import { buildReasoningContext } from "@/features/reasoning-engine/context-builder";
import {
  buildCompressedMemoryContext,
  buildReasoningFindingSummary,
  buildReasoningHypothesis,
  buildReasoningRequest,
  buildResearchHypothesis,
  buildResearchResult,
  FIXED_TIMESTAMP,
} from "@/features/reasoning-engine/test-fixtures";
import type {
  ReasoningConclusion,
  ReasoningConfidence,
  ReasoningHypothesis,
  ReasoningUncertainty,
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

const NEUTRAL_CONFIDENCE: ReasoningConfidence = {
  tier: "INSUFFICIENT",
  score: null,
  factors: {
    primaryConclusionResearchConfidence: null,
    evidenceCoverage: 0,
    contradictionPenalty: 0,
    competingHypothesisPenalty: 0,
    memoryCorroboration: "NONE",
  },
};
const NEUTRAL_UNCERTAINTY: ReasoningUncertainty = {
  level: "LOW",
  reasons: [],
  missingEvidence: [],
};

function sequentialId(): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `test-reasoning-id-${n}`;
  };
}

describe("deriveResultStatus", () => {
  it("returns NO_REASONING_NEEDED for that mode regardless of conclusions", () => {
    expect(
      deriveResultStatus({
        mode: "NO_REASONING_NEEDED",
        primaryConclusion: null,
        alternativeConclusions: [],
        rejectedConclusions: [],
      }),
    ).toBe("NO_REASONING_NEEDED");
  });

  it("returns INSUFFICIENT_EVIDENCE for INSUFFICIENT_CONTEXT mode", () => {
    expect(
      deriveResultStatus({
        mode: "INSUFFICIENT_CONTEXT",
        primaryConclusion: null,
        alternativeConclusions: [],
        rejectedConclusions: [],
      }),
    ).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("returns INSUFFICIENT_EVIDENCE when there are no conclusions at all", () => {
    expect(
      deriveResultStatus({
        mode: "STANDARD",
        primaryConclusion: null,
        alternativeConclusions: [],
        rejectedConclusions: [],
      }),
    ).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("returns COMPLETED whenever a primary conclusion exists", () => {
    const hypothesis = buildReasoningHypothesis();
    expect(
      deriveResultStatus({
        mode: "STANDARD",
        primaryConclusion: toConclusion(hypothesis),
        alternativeConclusions: [],
        rejectedConclusions: [],
      }),
    ).toBe("COMPLETED");
  });

  it("returns CONFLICTING_EVIDENCE when 2+ alternatives are COMPETING and there is no primary", () => {
    const a = toConclusion(buildReasoningHypothesis({ hypothesisId: "ha", status: "COMPETING" }));
    const b = toConclusion(buildReasoningHypothesis({ hypothesisId: "hb", status: "COMPETING" }));
    expect(
      deriveResultStatus({
        mode: "STANDARD",
        primaryConclusion: null,
        alternativeConclusions: [a, b],
        rejectedConclusions: [],
      }),
    ).toBe("CONFLICTING_EVIDENCE");
  });

  it("returns INSUFFICIENT_EVIDENCE when alternatives exist but fewer than 2 are COMPETING and there is no primary", () => {
    const a = toConclusion(buildReasoningHypothesis({ hypothesisId: "ha", status: "WEAK" }));
    expect(
      deriveResultStatus({
        mode: "STANDARD",
        primaryConclusion: null,
        alternativeConclusions: [a],
        rejectedConclusions: [],
      }),
    ).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("returns INSUFFICIENT_EVIDENCE when only rejected conclusions exist (real output, just none usable)", () => {
    const a = toConclusion(buildReasoningHypothesis({ hypothesisId: "ha", status: "REJECTED" }));
    expect(
      deriveResultStatus({
        mode: "STANDARD",
        primaryConclusion: null,
        alternativeConclusions: [],
        rejectedConclusions: [a],
      }),
    ).toBe("INSUFFICIENT_EVIDENCE");
  });
});

describe("buildReasoningResult — assembly", () => {
  const context = buildReasoningContext({
    request: buildReasoningRequest({ reasoningRequired: true, reasoningDepth: "STANDARD" }),
    finding: buildReasoningFindingSummary(),
    researchResult: buildResearchResult({ hypotheses: [buildResearchHypothesis()] }),
    evidence: [],
    families: [],
    memory: buildCompressedMemoryContext({ facts: [] }),
    now: FIXED_TIMESTAMP,
  });

  it("populates every required field of the stable contract", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1" });
    const conclusion = toConclusion(hypothesis);
    const result = buildReasoningResult({
      context,
      status: "COMPLETED",
      primaryConclusion: conclusion,
      alternativeConclusions: [],
      rejectedConclusions: [],
      unresolvedQuestions: [],
      scenarios: [],
      memorySummary: {
        facts: [],
        recurrenceNoted: false,
        priorResearchNoted: false,
        priorDismissalNoted: false,
      },
      materiality: 60,
      confidence: NEUTRAL_CONFIDENCE,
      uncertainty: NEUTRAL_UNCERTAINTY,
      hypothesesById: new Map([["h1", hypothesis]]),
      generateId: sequentialId(),
    });

    expect(result.reasoningId).toBe("test-reasoning-id-1");
    expect(result.requestId).toBe(context.request.findingId);
    expect(result.findingId).toBe(context.finding.findingId);
    expect(result.mode).toBe(context.mode);
    expect(result.status).toBe("COMPLETED");
    expect(result.primaryConclusion).toEqual(conclusion);
    expect(result.deterministicVersion).toBe(DETERMINISTIC_VERSION);
    expect(result.generatedAt).toBe(FIXED_TIMESTAMP);
    expect(result.cacheFingerprint).toEqual(expect.any(String));
    expect(result.failureMetadata).toBeNull();
  });

  it("caps expiresAt at the research result's own expiry when it is earlier than the max TTL", () => {
    const earlyExpiryContext = buildReasoningContext({
      request: buildReasoningRequest({ reasoningRequired: true }),
      finding: buildReasoningFindingSummary(),
      researchResult: buildResearchResult({
        hypotheses: [buildResearchHypothesis()],
        expiresAt: "2026-01-01T01:00:00.000Z", // 1h after FIXED_TIMESTAMP, well under the 6h ceiling
      }),
      evidence: [],
      families: [],
      memory: buildCompressedMemoryContext({ facts: [] }),
      now: FIXED_TIMESTAMP,
    });
    const result = buildReasoningResult({
      context: earlyExpiryContext,
      status: "COMPLETED",
      primaryConclusion: null,
      alternativeConclusions: [],
      rejectedConclusions: [],
      unresolvedQuestions: [],
      scenarios: [],
      memorySummary: {
        facts: [],
        recurrenceNoted: false,
        priorResearchNoted: false,
        priorDismissalNoted: false,
      },
      materiality: 0,
      confidence: NEUTRAL_CONFIDENCE,
      uncertainty: NEUTRAL_UNCERTAINTY,
      hypothesesById: new Map(),
    });
    expect(result.expiresAt).toBe("2026-01-01T01:00:00.000Z");
  });

  it("populates failureMetadata only when failureReason is supplied", () => {
    const withFailure = buildReasoningResult({
      context,
      status: "FAILED",
      primaryConclusion: null,
      alternativeConclusions: [],
      rejectedConclusions: [],
      unresolvedQuestions: [],
      scenarios: [],
      memorySummary: {
        facts: [],
        recurrenceNoted: false,
        priorResearchNoted: false,
        priorDismissalNoted: false,
      },
      materiality: 0,
      confidence: NEUTRAL_CONFIDENCE,
      uncertainty: NEUTRAL_UNCERTAINTY,
      hypothesesById: new Map(),
      failureReason: "compareHypotheses threw",
    });
    expect(withFailure.failureMetadata).toEqual({ reason: "compareHypotheses threw" });
  });

  it("produces the same cacheFingerprint for identical logical inputs, a different one for a different mode", () => {
    const build = (mode: typeof context.mode) =>
      buildReasoningResult({
        context: { ...context, mode },
        status: "COMPLETED",
        primaryConclusion: null,
        alternativeConclusions: [],
        rejectedConclusions: [],
        unresolvedQuestions: [],
        scenarios: [],
        memorySummary: {
          facts: [],
          recurrenceNoted: false,
          priorResearchNoted: false,
          priorDismissalNoted: false,
        },
        materiality: 0,
        confidence: NEUTRAL_CONFIDENCE,
        uncertainty: NEUTRAL_UNCERTAINTY,
        hypothesesById: new Map(),
      });
    expect(build("STANDARD").cacheFingerprint).toBe(build("STANDARD").cacheFingerprint);
    expect(build("STANDARD").cacheFingerprint).not.toBe(build("DEEP").cacheFingerprint);
  });

  it("never mutates the input context or conclusion objects", () => {
    const hypothesis = buildReasoningHypothesis({ hypothesisId: "h1" });
    const conclusion = toConclusion(hypothesis);
    const snapshot = JSON.parse(JSON.stringify({ context, conclusion }));
    Object.freeze(conclusion);
    expect(() =>
      buildReasoningResult({
        context,
        status: "COMPLETED",
        primaryConclusion: conclusion,
        alternativeConclusions: [],
        rejectedConclusions: [],
        unresolvedQuestions: [],
        scenarios: [],
        memorySummary: {
          facts: [],
          recurrenceNoted: false,
          priorResearchNoted: false,
          priorDismissalNoted: false,
        },
        materiality: 0,
        confidence: NEUTRAL_CONFIDENCE,
        uncertainty: NEUTRAL_UNCERTAINTY,
        hypothesesById: new Map([["h1", hypothesis]]),
      }),
    ).not.toThrow();
    expect(JSON.parse(JSON.stringify({ context, conclusion }))).toEqual(snapshot);
  });

  it("is deterministic across repeated calls given the same injected generateId sequence", () => {
    const buildOnce = () =>
      buildReasoningResult({
        context,
        status: "COMPLETED",
        primaryConclusion: null,
        alternativeConclusions: [],
        rejectedConclusions: [],
        unresolvedQuestions: [],
        scenarios: [],
        memorySummary: {
          facts: [],
          recurrenceNoted: false,
          priorResearchNoted: false,
          priorDismissalNoted: false,
        },
        materiality: 0,
        confidence: NEUTRAL_CONFIDENCE,
        uncertainty: NEUTRAL_UNCERTAINTY,
        hypothesesById: new Map(),
        generateId: () => "fixed-id",
      });
    expect(buildOnce()).toEqual(buildOnce());
  });
});
