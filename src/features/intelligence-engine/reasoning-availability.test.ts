import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phase 4C — `buildReasoningAvailabilityMap` (in `service.ts` — NOT
 * `actions.ts`, since a `"use server"` file may only export async
 * functions) is the pure aggregation step `getWavjorIntelligenceAction`
 * uses to fold Reasoning availability into its response, mocked here at the
 * `reasoning-engine/availability` boundary so these tests verify ONLY this
 * function's own aggregation logic (which findings it asks about, how it
 * keys the result) — never the real cache-peeking behavior itself, which
 * `availability.test.ts` already covers exhaustively.
 */
vi.mock("@/features/reasoning-engine/availability", () => ({
  peekReasoningAvailability: vi.fn(),
}));

import { peekReasoningAvailability } from "@/features/reasoning-engine/availability";
import { buildReasoningAvailabilityMap } from "@/features/intelligence-engine/service";
import type {
  IntelligenceSignal,
  IntelligenceStory,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type { BrainOutput, ReasoningRequest } from "@/features/intelligence-engine/brain/types";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";

const NOW = "2026-01-01T00:00:00.000Z";

function buildStory(overrides: Partial<IntelligenceStory> = {}): IntelligenceStory {
  return {
    id: "story:symbol:AAPL",
    headline: "AAPL concentration is elevated",
    summary: "AAPL concentration is elevated.",
    signalIds: [],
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

function buildBrainOutput(overrides: Partial<BrainOutput> = {}): BrainOutput {
  return {
    compoundFindings: [],
    conflictFindings: [],
    ranked: [],
    evidenceGraph: { nodes: [], edges: [] },
    reasoningRequests: [],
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
    signals: [] as IntelligenceSignal[],
    generatedAt: NOW,
    brain: buildBrainOutput(),
    ...overrides,
  };
}

function buildRequest(overrides: Partial<ReasoningRequest> = {}): ReasoningRequest {
  return {
    findingId: "story:symbol:AAPL",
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

const MEMORY: CompressedMemoryContext = { facts: [], retrievedAt: NOW };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("buildReasoningAvailabilityMap", () => {
  it("returns {} when the Brain did not run — a non-eligible/pre-Brain context", () => {
    const context = buildContext({ brain: null });
    expect(buildReasoningAvailabilityMap(context, MEMORY)).toEqual({});
    expect(peekReasoningAvailability).not.toHaveBeenCalled();
  });

  it("skips every request the Brain marked reasoningRequired: false — never peeked at all", () => {
    const context = buildContext({
      brain: buildBrainOutput({
        reasoningRequests: [buildRequest({ reasoningRequired: false, reasoningDepth: "NONE" })],
      }),
    });
    expect(buildReasoningAvailabilityMap(context, MEMORY)).toEqual({});
    expect(peekReasoningAvailability).not.toHaveBeenCalled();
  });

  it("peeks (never runs) availability for every reasoningRequired finding and keys the result by findingId", () => {
    const requestA = buildRequest({ findingId: "finding-a" });
    const requestB = buildRequest({ findingId: "finding-b" });
    const context = buildContext({
      brain: buildBrainOutput({ reasoningRequests: [requestA, requestB] }),
    });

    vi.mocked(peekReasoningAvailability).mockImplementation((_context, findingId) => ({
      available: true,
      status: findingId === "finding-a" ? "AVAILABLE" : "NOT_STARTED",
      mode: findingId === "finding-a" ? "STANDARD" : null,
      confidenceTier: findingId === "finding-a" ? "HIGH" : null,
    }));

    const result = buildReasoningAvailabilityMap(context, MEMORY);

    expect(peekReasoningAvailability).toHaveBeenCalledTimes(2);
    expect(peekReasoningAvailability).toHaveBeenCalledWith(context, "finding-a", MEMORY);
    expect(peekReasoningAvailability).toHaveBeenCalledWith(context, "finding-b", MEMORY);
    expect(result).toEqual({
      "finding-a": {
        available: true,
        status: "AVAILABLE",
        mode: "STANDARD",
        confidenceTier: "HIGH",
      },
      "finding-b": { available: true, status: "NOT_STARTED", mode: null, confidenceTier: null },
    });
  });

  it("a finding absent from the map (not reasoningRequired, or Brain didn't run) is the caller's own NOT_ELIGIBLE signal — this function never fabricates an entry for it", () => {
    const context = buildContext({
      brain: buildBrainOutput({
        reasoningRequests: [buildRequest({ findingId: "eligible-finding" })],
      }),
    });
    vi.mocked(peekReasoningAvailability).mockReturnValue({
      available: true,
      status: "NOT_STARTED",
      mode: null,
      confidenceTier: null,
    });

    const result = buildReasoningAvailabilityMap(context, MEMORY);
    expect(result["some-other-finding"]).toBeUndefined();
    expect(Object.keys(result)).toEqual(["eligible-finding"]);
  });
});
