import { describe, expect, it } from "vitest";
import {
  resolveReasoningFindingSummary,
  resolveReasoningRequestForFinding,
} from "@/features/reasoning-engine/request-resolver";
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

const NOW = "2026-01-01T00:00:00.000Z";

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
    id: "story:symbol:AAPL",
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

function buildRankedFinding(overrides: Partial<RankedFinding> = {}): RankedFinding {
  return {
    id: "story:symbol:AAPL",
    kind: "story",
    finding: buildStory(),
    importance: 70,
    suppressed: false,
    ...overrides,
  };
}

function buildBrainOutput(overrides: Partial<BrainOutput> = {}): BrainOutput {
  return {
    compoundFindings: [],
    conflictFindings: [],
    ranked: [buildRankedFinding()],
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

describe("resolveReasoningRequestForFinding", () => {
  it("resolves the real ReasoningRequest for a valid finding, unchanged", () => {
    const request = buildReasoningRequest({ reason: "a real Brain reason" });
    const context = buildContext({ brain: buildBrainOutput({ reasoningRequests: [request] }) });
    const resolved = resolveReasoningRequestForFinding(context, "story:symbol:AAPL");
    expect(resolved).toBe(request);
    expect(resolved?.reason).toBe("a real Brain reason");
  });

  it("returns null when the finding is absent from the current Brain run", () => {
    const context = buildContext();
    expect(resolveReasoningRequestForFinding(context, "story:symbol:NOTHERE")).toBeNull();
  });

  it("returns null when reasoning is not required for the finding", () => {
    const request = buildReasoningRequest({ reasoningRequired: false, reasoningDepth: "NONE" });
    const context = buildContext({ brain: buildBrainOutput({ reasoningRequests: [request] }) });
    expect(resolveReasoningRequestForFinding(context, "story:symbol:AAPL")).toBeNull();
  });

  it("returns null when the Brain did not run at all", () => {
    const context = buildContext({ brain: null });
    expect(resolveReasoningRequestForFinding(context, "story:symbol:AAPL")).toBeNull();
  });

  it("cannot be forged by client code — the function signature accepts only a context and a plain findingId string, never a ReasoningRequest", () => {
    // Structural guarantee: resolveReasoningRequestForFinding.length === 2
    // (context, findingId) — there is no third parameter a caller could use
    // to pass a pre-built ReasoningRequest through.
    expect(resolveReasoningRequestForFinding.length).toBe(2);
  });
});

describe("resolveReasoningFindingSummary", () => {
  it("resolves a real finding summary for a plain story, using its own direction", () => {
    const context = buildContext();
    const summary = resolveReasoningFindingSummary(context, "story:symbol:AAPL");
    expect(summary).toEqual({
      findingId: "story:symbol:AAPL",
      headline: "AAPL concentration is elevated",
      summary: "AAPL concentration is elevated.",
      confidence: 80,
      priorityBand: "HIGH",
      personalImpact: 60,
      direction: "negative",
    });
  });

  it("returns null when the finding is absent", () => {
    const context = buildContext();
    expect(resolveReasoningFindingSummary(context, "story:symbol:NOTHERE")).toBeNull();
  });

  it("returns null when the Brain did not run", () => {
    const context = buildContext({ brain: null });
    expect(resolveReasoningFindingSummary(context, "story:symbol:AAPL")).toBeNull();
  });

  it("maps a compound finding to direction 'negative' and pulls the real max personalImpact from its constituent signals", () => {
    const signalA = buildSignal({ id: "s1", personalImpact: 40 });
    const signalB = buildSignal({ id: "s2", personalImpact: 90 });
    const compound = {
      id: "compound:same-category:s1:s2",
      kind: "compound" as const,
      signalIds: ["s1", "s2"],
      storyIds: [],
      relationshipKind: "same-category" as const,
      headline: "Compound headline",
      summary: "Compound summary",
      strength: 70,
      confidence: 75,
      entity: { type: "holding" as const, symbol: "AAPL", label: "AAPL" },
      evidence: [],
      priority: 70,
      priorityBand: "HIGH" as const,
    };
    const context = buildContext({
      signals: [signalA, signalB],
      brain: buildBrainOutput({
        ranked: [
          {
            id: compound.id,
            kind: "compound",
            finding: compound,
            importance: 80,
            suppressed: false,
          },
        ],
      }),
    });
    const summary = resolveReasoningFindingSummary(context, compound.id);
    expect(summary?.direction).toBe("negative");
    expect(summary?.personalImpact).toBe(90);
  });

  it("maps a conflict finding to direction 'neutral'", () => {
    const conflict = {
      id: "conflict:performance-vs-risk:s1:s2",
      kind: "conflict" as const,
      signalIds: ["signal-1", "signal-2"] as [string, string],
      conflictKind: "performance-vs-risk" as const,
      severity: 70,
      headline: "Conflict headline",
      summary: "Conflict summary",
      entity: { type: "holding" as const, symbol: "AAPL", label: "AAPL" },
      evidence: [],
      priority: 70,
      priorityBand: "HIGH" as const,
      confidence: 65,
    };
    const context = buildContext({
      brain: buildBrainOutput({
        ranked: [
          {
            id: conflict.id,
            kind: "conflict",
            finding: conflict,
            importance: 80,
            suppressed: false,
          },
        ],
      }),
    });
    const summary = resolveReasoningFindingSummary(context, conflict.id);
    expect(summary?.direction).toBe("neutral");
    expect(summary?.confidence).toBe(65);
  });

  it("defaults personalImpact to 0 when no real signal resolves for the finding's signalIds", () => {
    const context = buildContext({
      signals: [],
      brain: buildBrainOutput({
        ranked: [buildRankedFinding({ finding: buildStory({ signalIds: ["missing-signal"] }) })],
      }),
    });
    const summary = resolveReasoningFindingSummary(context, "story:symbol:AAPL");
    expect(summary?.personalImpact).toBe(0);
  });
});
