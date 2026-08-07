import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearReasoningResultCache,
  computeReasoningCacheFingerprint,
  getCachedReasoningResult,
  peekCachedReasoningResult,
  reasoningResultTtlMs,
  setCachedReasoningResult,
} from "@/features/reasoning-engine/cache";
import { DETERMINISTIC_VERSION } from "@/features/reasoning-engine/result-builder";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

function buildResult(overrides: Partial<ReasoningResult> = {}): ReasoningResult {
  return {
    reasoningId: "r1",
    requestId: "f1",
    findingId: "f1",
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
      tier: "INSUFFICIENT",
      score: null,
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
    generatedAt: "2026-01-01T00:00:00.000Z",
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

describe("computeReasoningCacheFingerprint — deterministic key", () => {
  it("produces the same fingerprint for identical logical inputs", () => {
    const input = {
      findingId: "f1",
      reasoningDepth: "STANDARD" as const,
      researchCacheFingerprint: "research:abc",
      memoryFacts: ["fact a", "fact b"],
    };
    expect(computeReasoningCacheFingerprint(input)).toBe(computeReasoningCacheFingerprint(input));
  });

  it("is unaffected by memory fact ORDER, only by memory fact CONTENT", () => {
    const a = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["fact a", "fact b"],
    });
    const b = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["fact b", "fact a"],
    });
    expect(a).toBe(b);
  });

  it("changes when findingId changes", () => {
    const a = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    const b = computeReasoningCacheFingerprint({
      findingId: "f2",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    expect(a).not.toBe(b);
  });

  it("changes when reasoningDepth changes", () => {
    const a = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    const b = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "DEEP",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    expect(a).not.toBe(b);
  });

  it("changes when the Research cache fingerprint changes (a re-collected ResearchResult invalidates reasoning)", () => {
    const a = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: "research:v1",
      memoryFacts: [],
    });
    const b = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: "research:v2",
      memoryFacts: [],
    });
    expect(a).not.toBe(b);
  });

  it("changes when memory fact content materially changes", () => {
    const a = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["This has appeared 2 times recently."],
    });
    const b = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["This has appeared 3 times recently."],
    });
    expect(a).not.toBe(b);
  });

  it("distinguishes 'no research at all' (null) from a real research fingerprint string", () => {
    const withNull = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    const withReal = computeReasoningCacheFingerprint({
      findingId: "f1",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: "null",
      memoryFacts: [],
    });
    expect(withNull).not.toBe(withReal);
  });
});

describe("cache get/set/peek — hit and expiry", () => {
  it("returns null for a fingerprint that was never cached", () => {
    expect(getCachedReasoningResult("nonexistent")).toBeNull();
    expect(peekCachedReasoningResult("nonexistent")).toBeNull();
  });

  it("returns the cached result on a hit, via both get and peek", () => {
    const result = buildResult();
    setCachedReasoningResult("fp1", result, 60_000);
    expect(getCachedReasoningResult("fp1")).toBe(result);
    expect(peekCachedReasoningResult("fp1")).toBe(result);
  });

  it("evicts an expired entry on read, never serving it past its TTL", () => {
    vi.useFakeTimers();
    try {
      const result = buildResult();
      setCachedReasoningResult("fp1", result, 1000);
      vi.advanceTimersByTime(1001);
      expect(getCachedReasoningResult("fp1")).toBeNull();
      // Confirms eviction, not just a stale read: a second read also misses.
      expect(getCachedReasoningResult("fp1")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not cache a non-positive TTL", () => {
    setCachedReasoningResult("fp1", buildResult(), 0);
    expect(getCachedReasoningResult("fp1")).toBeNull();
  });

  it("peek never mutates cache state (read-only)", () => {
    const result = buildResult();
    setCachedReasoningResult("fp1", result, 60_000);
    peekCachedReasoningResult("fp1");
    peekCachedReasoningResult("fp1");
    expect(getCachedReasoningResult("fp1")).toBe(result);
  });
});

describe("reasoningResultTtlMs", () => {
  it("computes a positive TTL when expiresAt is after now", () => {
    expect(reasoningResultTtlMs("2026-01-01T01:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBe(
      60 * 60 * 1000,
    );
  });

  it("never returns a negative TTL when expiresAt is already in the past", () => {
    expect(reasoningResultTtlMs("2020-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z")).toBe(0);
  });
});

afterEach(() => {
  clearReasoningResultCache();
});
