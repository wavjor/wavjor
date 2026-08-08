import { afterEach, describe, expect, it } from "vitest";
import {
  recordReasoningEvent,
  recordReasoningOutcome,
  setReasoningObservabilitySink,
  type ReasoningObservabilityEvent,
  type ReasoningObservabilitySink,
} from "@/features/reasoning-engine/observability";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * Phase 4D.3 — the sink contract (never-throw guarantee, custom sink
 * wiring) and `recordReasoningOutcome`'s pure COMPLETED/PARTIAL/FAILED
 * dispatch, tested directly against hand-built fixtures rather than through
 * a full reasoning run — `service.ts`'s own tests (`service.test.ts`)
 * exercise the real integration paths (cache hit, persisted hit, fresh
 * lifecycle) that call into this module.
 */

function buildResult(overrides: Partial<ReasoningResult> = {}): ReasoningResult {
  return {
    reasoningId: "r1",
    requestId: "f1",
    findingId: "story:symbol:AAPL",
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
      facts: ["a real fact that must never leak into a log event"],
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
        primaryConclusionResearchConfidence: 60,
        evidenceCoverage: 40,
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
    deterministicVersion: "reasoning-engine:4A.2",
    failureMetadata: null,
    ...overrides,
  };
}

function collectingSink(): {
  sink: ReasoningObservabilitySink;
  events: ReasoningObservabilityEvent[];
} {
  const events: ReasoningObservabilityEvent[] = [];
  return { sink: { record: (event) => events.push(event) }, events };
}

afterEach(() => {
  // Every test that swaps the sink must restore the default — never let a
  // custom test sink leak into a later test's console output.
  setReasoningObservabilitySink(null);
});

describe("recordReasoningEvent — sink contract", () => {
  it("the default console sink never throws for a real event shape", () => {
    expect(() =>
      recordReasoningEvent({
        type: "REASONING_REQUESTED",
        timestamp: "2026-01-01T00:00:00.000Z",
        userId: "user-1",
        isDevPreview: false,
        findingId: "story:symbol:AAPL",
        entryPoint: "peek",
        eligible: true,
      }),
    ).not.toThrow();
  });

  it("routes every event to the currently active custom sink", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningEvent({
      type: "REASONING_CACHE_HIT",
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "user-1",
      isDevPreview: false,
      findingId: "story:symbol:AAPL",
      mode: "STANDARD",
      status: "COMPLETED",
      confidenceTier: "MODERATE",
    });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe("REASONING_CACHE_HIT");
  });

  it("swallows a throwing sink — observability failure must never break Reasoning", () => {
    setReasoningObservabilitySink({
      record: () => {
        throw new Error("sink outage");
      },
    });

    expect(() =>
      recordReasoningEvent({
        type: "REASONING_STARTED",
        timestamp: "2026-01-01T00:00:00.000Z",
        userId: "user-1",
        isDevPreview: false,
        findingId: "story:symbol:AAPL",
        requestedDepth: "STANDARD",
        researchAvailable: false,
        memoryDegraded: false,
      }),
    ).not.toThrow();
  });

  it("passing null to setReasoningObservabilitySink restores the default console sink", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);
    setReasoningObservabilitySink(null);

    recordReasoningEvent({
      type: "REASONING_PERSISTENCE_FAILED",
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "user-1",
      isDevPreview: false,
      findingId: "story:symbol:AAPL",
      resultStatus: "COMPLETED",
    });

    expect(events).toHaveLength(0);
  });
});

describe("recordReasoningOutcome — COMPLETED/PARTIAL/FAILED dispatch", () => {
  it("emits REASONING_COMPLETED for a COMPLETED result", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningOutcome(buildResult({ status: "COMPLETED" }), {
      userId: "user-1",
      isDevPreview: false,
      durationMs: 42,
    });

    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event.type).toBe("REASONING_COMPLETED");
    expect(event).toMatchObject({
      type: "REASONING_COMPLETED",
      findingId: "story:symbol:AAPL",
      mode: "STANDARD",
      status: "COMPLETED",
      confidenceTier: "MODERATE",
      durationMs: 42,
      deterministicVersion: "reasoning-engine:4A.2",
    });
  });

  it("also emits REASONING_COMPLETED for every other non-PARTIAL/FAILED status (INSUFFICIENT_EVIDENCE, CONFLICTING_EVIDENCE, NO_REASONING_NEEDED)", () => {
    for (const status of [
      "INSUFFICIENT_EVIDENCE",
      "CONFLICTING_EVIDENCE",
      "NO_REASONING_NEEDED",
    ] as const) {
      const { sink, events } = collectingSink();
      setReasoningObservabilitySink(sink);
      recordReasoningOutcome(buildResult({ status }), {
        userId: "user-1",
        isDevPreview: false,
        durationMs: 1,
      });
      expect(events[0]!.type).toBe("REASONING_COMPLETED");
      expect((events[0] as { status: string }).status).toBe(status);
    }
  });

  it("emits REASONING_PARTIAL for a PARTIAL result — the one status only reachable in the real pipeline via an injected failing stage", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningOutcome(
      buildResult({ status: "PARTIAL", failureMetadata: { reason: "simulated scenario failure" } }),
      { userId: "user-1", isDevPreview: true, durationMs: 17 },
    );

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "REASONING_PARTIAL",
      status: "PARTIAL",
      isDevPreview: true,
      durationMs: 17,
    });
  });

  it("emits REASONING_FAILED (stage ORCHESTRATOR) for a FAILED result, never REASONING_COMPLETED/PARTIAL", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningOutcome(
      buildResult({ status: "FAILED", failureMetadata: { reason: "cost gate rejected" } }),
      { userId: "user-1", isDevPreview: false, durationMs: 3 },
    );

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "REASONING_FAILED",
      stage: "ORCHESTRATOR",
      findingId: "story:symbol:AAPL",
      durationMs: 3,
      mode: "STANDARD",
      deterministicVersion: "reasoning-engine:4A.2",
    });
  });

  it("never includes failureMetadata.reason (the raw error text) in the emitted event", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningOutcome(
      buildResult({
        status: "FAILED",
        failureMetadata: { reason: "some possibly-sensitive detail" },
      }),
      { userId: "user-1", isDevPreview: false, durationMs: 3 },
    );

    expect(JSON.stringify(events[0])).not.toContain("possibly-sensitive detail");
  });
});

describe("bounded metadata — no raw payload ever reaches an event", () => {
  it("every field on every sample event is a primitive (string/number/boolean/null) — never an array or nested object", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningEvent({
      type: "REASONING_REQUESTED",
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "user-1",
      isDevPreview: false,
      findingId: "story:symbol:AAPL",
      entryPoint: "start",
      eligible: true,
    });
    recordReasoningEvent({
      type: "REASONING_STARTED",
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "user-1",
      isDevPreview: false,
      findingId: "story:symbol:AAPL",
      requestedDepth: "DEEP",
      researchAvailable: true,
      memoryDegraded: false,
    });
    recordReasoningOutcome(buildResult({ status: "COMPLETED" }), {
      userId: "user-1",
      isDevPreview: false,
      durationMs: 5,
    });
    recordReasoningOutcome(buildResult({ status: "PARTIAL" }), {
      userId: "user-1",
      isDevPreview: false,
      durationMs: 5,
    });
    recordReasoningOutcome(buildResult({ status: "FAILED" }), {
      userId: "user-1",
      isDevPreview: false,
      durationMs: 5,
    });
    recordReasoningEvent({
      type: "REASONING_FEEDBACK_SUBMITTED",
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "user-1",
      isDevPreview: false,
      reasoningResultId: "reasoning-1",
      feedbackType: "HELPFUL",
    });

    expect(events.length).toBeGreaterThan(0);
    for (const event of events) {
      for (const [key, value] of Object.entries(event)) {
        const isPrimitive =
          value === null || ["string", "number", "boolean"].includes(typeof value);
        expect(
          isPrimitive,
          `${event.type}.${key} must be a bounded primitive, got ${typeof value}`,
        ).toBe(true);
      }
    }
  });

  it("a feedback event never carries a note/free-text field, only the closed feedbackType enum and an opaque id", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    recordReasoningEvent({
      type: "REASONING_FEEDBACK_UPDATED",
      timestamp: "2026-01-01T00:00:00.000Z",
      userId: "user-1",
      isDevPreview: false,
      reasoningResultId: "reasoning-1",
      feedbackType: "NOT_HELPFUL",
    });

    expect(Object.keys(events[0]!).sort()).toEqual(
      ["feedbackType", "isDevPreview", "reasoningResultId", "timestamp", "type", "userId"].sort(),
    );
  });
});

describe("deterministic event metadata", () => {
  it("recordReasoningOutcome produces identical (non-timestamp) fields across two calls with the same result/common inputs", () => {
    const { sink, events } = collectingSink();
    setReasoningObservabilitySink(sink);

    const result = buildResult({ status: "COMPLETED" });
    recordReasoningOutcome(result, { userId: "user-1", isDevPreview: false, durationMs: 10 });
    recordReasoningOutcome(result, { userId: "user-1", isDevPreview: false, durationMs: 10 });

    const [first, second] = events;
    const strip = (e: ReasoningObservabilityEvent) =>
      Object.fromEntries(Object.entries(e).filter(([key]) => key !== "timestamp"));
    expect(strip(first!)).toEqual(strip(second!));
  });
});
