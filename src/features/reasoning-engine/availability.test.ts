import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  NOT_ELIGIBLE_REASONING_AVAILABILITY,
  peekReasoningAvailability,
  peekReasoningResultFromContext,
} from "@/features/reasoning-engine/availability";
import {
  clearReasoningResultCache,
  computeReasoningCacheFingerprint,
  setCachedReasoningResult,
} from "@/features/reasoning-engine/cache";
import { DETERMINISTIC_VERSION } from "@/features/reasoning-engine/result-builder";
import type {
  IntelligenceSignal,
  IntelligenceStory,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type {
  BrainOutput,
  RankedFinding,
  ReasoningRequest,
} from "@/features/intelligence-engine/brain/types";
import type { ReasoningResult } from "@/features/reasoning-engine/types";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";

const NOW = "2026-01-01T00:00:00.000Z";
const FINDING_ID = "story:symbol:AAPL";

function buildSignal(overrides: Partial<IntelligenceSignal> = {}): IntelligenceSignal {
  return {
    id: "signal-1",
    evaluator: "concentration",
    entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    direction: "negative",
    strength: "STRONG",
    confidence: 80,
    personalImpact: 60,
    priority: 70,
    priorityBand: "HIGH",
    status: "active",
    headline: "Test signal",
    description: "Test signal description",
    evidence: [],
    createdAt: NOW,
    ...overrides,
  };
}

function buildStory(overrides: Partial<IntelligenceStory> = {}): IntelligenceStory {
  return {
    id: FINDING_ID,
    headline: "AAPL concentration is elevated",
    summary: "AAPL concentration is elevated.",
    signalIds: ["signal-1"],
    primaryEntity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    direction: "negative",
    priority: 70,
    priorityBand: "HIGH",
    confidence: 80,
    evidence: [],
    createdAt: NOW,
    ...overrides,
  };
}

function buildReasoningRequest(overrides: Partial<ReasoningRequest> = {}): ReasoningRequest {
  return {
    findingId: FINDING_ID,
    reasoningRequired: true,
    reasoningDepth: "STANDARD",
    reason: "test",
    evidenceIds: [],
    unresolvedQuestions: [],
    confidenceFloor: 60,
    tokenBudgetClass: "STANDARD",
    ...overrides,
  };
}

function buildBrainOutput(overrides: Partial<BrainOutput> = {}): BrainOutput {
  const ranked: RankedFinding = {
    id: FINDING_ID,
    kind: "story",
    finding: buildStory(),
    importance: 70,
    suppressed: false,
  };
  return {
    compoundFindings: [],
    conflictFindings: [],
    ranked: [ranked],
    evidenceGraph: { nodes: [], edges: [] },
    reasoningRequests: [buildReasoningRequest()],
    researchRequests: [],
    decisions: [],
    hypothesesByFinding: {},
    nextConsideration: null,
    relevanceAdjustments: [],
    ...overrides,
  };
}

function buildContext(
  overrides: Partial<WavjorIntelligenceContext> = {},
): WavjorIntelligenceContext {
  return {
    stories: [buildStory()],
    signals: [buildSignal()],
    generatedAt: NOW,
    brain: buildBrainOutput(),
    ...overrides,
  };
}

function buildMemory(overrides: Partial<CompressedMemoryContext> = {}): CompressedMemoryContext {
  return { facts: [], retrievedAt: NOW, ...overrides };
}

function buildReasoningResult(overrides: Partial<ReasoningResult> = {}): ReasoningResult {
  return {
    reasoningId: "r1",
    requestId: FINDING_ID,
    findingId: FINDING_ID,
    mode: "STANDARD",
    status: "COMPLETED",
    primaryConclusion: null,
    alternativeConclusions: [],
    rejectedConclusions: [],
    unresolvedQuestions: [],
    scenarios: [],
    evidenceCoverage: 0,
    supportingEvidenceIds: [],
    conflictingEvidenceIds: [],
    memorySummary: {
      facts: [],
      recurrenceNoted: false,
      priorResearchNoted: false,
      priorDismissalNoted: false,
    },
    materiality: 50,
    timeHorizon: "SHORT_TERM",
    confidence: {
      tier: "MODERATE",
      score: 55,
      factors: {
        primaryConclusionResearchConfidence: null,
        evidenceCoverage: 0,
        contradictionPenalty: 0,
        competingHypothesisPenalty: 0,
        memoryCorroboration: "NONE",
      },
    },
    uncertainty: { level: "LOW", reasons: [], missingEvidence: [] },
    missingEvidence: [],
    nextConsideration: null,
    researchNeeded: null,
    generatedAt: NOW,
    expiresAt: "2026-01-01T06:00:00.000Z",
    cacheFingerprint: "reasoning:test",
    deterministicVersion: DETERMINISTIC_VERSION,
    failureMetadata: null,
    ...overrides,
  };
}

beforeEach(() => {
  clearReasoningResultCache();
});
afterEach(() => {
  clearReasoningResultCache();
});

describe("peekReasoningResultFromContext", () => {
  it("returns null when the finding has no ReasoningRequest at all", () => {
    const context = buildContext({ brain: buildBrainOutput({ reasoningRequests: [] }) });
    expect(peekReasoningResultFromContext(context, FINDING_ID, buildMemory())).toBeNull();
  });

  it("returns null when the Brain did not run", () => {
    const context = buildContext({ brain: null });
    expect(peekReasoningResultFromContext(context, FINDING_ID, buildMemory())).toBeNull();
  });

  it("returns null when eligible but nothing has been cached yet — never runs reasoning itself", () => {
    const context = buildContext();
    expect(peekReasoningResultFromContext(context, FINDING_ID, buildMemory())).toBeNull();
  });

  it("returns the cached ReasoningResult when the fingerprint matches — the exact same fingerprint formula service.ts uses", () => {
    const context = buildContext();
    const memory = buildMemory({ facts: [{ subjectKey: "s", text: "Seen before." }] });
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: FINDING_ID,
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["Seen before."],
    });
    const result = buildReasoningResult({ cacheFingerprint: fingerprint });
    setCachedReasoningResult(fingerprint, result, 60_000);

    expect(peekReasoningResultFromContext(context, FINDING_ID, memory)).toBe(result);
  });

  it("a stale memory context (different facts) misses the cache entry keyed to the real memory", () => {
    const context = buildContext();
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: FINDING_ID,
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["Real fact."],
    });
    setCachedReasoningResult(fingerprint, buildReasoningResult(), 60_000);

    const staleMemory = buildMemory({ facts: [{ subjectKey: "s", text: "Different fact." }] });
    expect(peekReasoningResultFromContext(context, FINDING_ID, staleMemory)).toBeNull();
  });
});

describe("peekReasoningAvailability", () => {
  it("returns the shared NOT_ELIGIBLE constant when reasoning isn't required for the finding", () => {
    const context = buildContext({ brain: buildBrainOutput({ reasoningRequests: [] }) });
    expect(peekReasoningAvailability(context, FINDING_ID, buildMemory())).toEqual(
      NOT_ELIGIBLE_REASONING_AVAILABILITY,
    );
  });

  it("returns NOT_ELIGIBLE when the Brain did not run", () => {
    const context = buildContext({ brain: null });
    expect(peekReasoningAvailability(context, FINDING_ID, buildMemory()).status).toBe(
      "NOT_ELIGIBLE",
    );
  });

  it("returns NOT_STARTED (with no mode/confidenceTier) when eligible but nothing is cached yet", () => {
    const context = buildContext();
    expect(peekReasoningAvailability(context, FINDING_ID, buildMemory())).toEqual({
      available: true,
      status: "NOT_STARTED",
      mode: null,
      confidenceTier: null,
    });
  });

  it("returns AVAILABLE with the cached result's mode/confidenceTier — never the full ReasoningResult", () => {
    const context = buildContext();
    const memory = buildMemory();
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: FINDING_ID,
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    setCachedReasoningResult(
      fingerprint,
      buildReasoningResult({
        mode: "DEEP",
        confidence: {
          tier: "HIGH",
          score: 90,
          factors: {
            primaryConclusionResearchConfidence: 90,
            evidenceCoverage: 100,
            contradictionPenalty: 0,
            competingHypothesisPenalty: 0,
            memoryCorroboration: "NONE",
          },
        },
      }),
      60_000,
    );

    const availability = peekReasoningAvailability(context, FINDING_ID, memory);
    expect(availability).toEqual({
      available: true,
      status: "AVAILABLE",
      mode: "DEEP",
      confidenceTier: "HIGH",
    });
    expect(availability).not.toHaveProperty("primaryConclusion");
  });

  it("never mutates the cache or starts a reasoning run — repeated peeks return the same state", () => {
    const context = buildContext();
    const first = peekReasoningAvailability(context, FINDING_ID, buildMemory());
    const second = peekReasoningAvailability(context, FINDING_ID, buildMemory());
    expect(first).toEqual(second);
    expect(first.status).toBe("NOT_STARTED");
  });
});
