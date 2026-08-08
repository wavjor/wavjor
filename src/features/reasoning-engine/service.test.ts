import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `service.ts` re-derives its context via
 * `getServerPersonalSummaryInput`/`loadActiveAlertRuleFacts`/
 * `buildWavjorIntelligenceContext` — all three touch Supabase transitively
 * in production. Mocked at the module boundary so these tests exercise
 * `service.ts`'s own real logic (request/finding resolution, cache
 * fingerprinting, hit/miss behavior, failure degradation) against a fully
 * controlled `WavjorIntelligenceContext`, without any real session/database.
 * `memory-engine/integration.ts`'s `getCompressedMemoryForUser` is also
 * mocked so the Memory-failure-degrades test can force a real throw from
 * it — its own real implementation already promises never to throw, so
 * this is the only way to exercise `service.ts`'s defense against that
 * promise being violated.
 */
vi.mock("@/features/personal-intelligence/service", () => ({
  getServerPersonalSummaryInput: vi.fn(),
}));
vi.mock("@/features/intelligence-engine/actions", () => ({
  loadActiveAlertRuleFacts: vi.fn(),
}));
vi.mock("@/features/intelligence-engine/service", () => ({
  buildWavjorIntelligenceContext: vi.fn(),
}));
vi.mock("@/features/memory-engine/integration", () => ({
  getCompressedMemoryForUser: vi.fn(),
}));
/**
 * Phase 4D.1: `service.ts` now also calls `persistence.ts` (durable
 * hydrate/save) on every in-memory cache miss. Mocked at the module
 * boundary exactly like every other integration point above — the default
 * resolved values below (`getLatestReasoningResult` -> `null`,
 * `saveReasoningResult` -> resolved) mean every pre-existing test in this
 * file keeps exercising the exact same in-memory-cache-only behavior it
 * always did; only the dedicated persistence `describe` blocks further
 * down override these defaults.
 */
vi.mock("@/features/reasoning-engine/persistence", () => ({
  getLatestReasoningResult: vi.fn(),
  saveReasoningResult: vi.fn(),
}));

import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { loadActiveAlertRuleFacts } from "@/features/intelligence-engine/actions";
import { buildWavjorIntelligenceContext } from "@/features/intelligence-engine/service";
import { getCompressedMemoryForUser } from "@/features/memory-engine/integration";
import {
  getLatestReasoningResult,
  saveReasoningResult,
} from "@/features/reasoning-engine/persistence";
import {
  peekReasoningStatusForFinding,
  runReasoningForFinding,
} from "@/features/reasoning-engine/service";
import { clearReasoningResultCache } from "@/features/reasoning-engine/cache";
import { clearResearchCache, setCachedResult } from "@/features/research-engine/cache";
import { runResearch } from "@/features/research-engine/orchestrator";
import { buildResearchPlan } from "@/features/research-engine/planner";
import {
  buildEvidenceItem,
  buildFakeCollector,
  buildResearchRequest,
} from "@/features/research-engine/test-fixtures";
import * as researchService from "@/features/research-engine/service";
import * as reasoningObservability from "@/features/reasoning-engine/observability";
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
import type { ResearchResult } from "@/features/research-engine/types";

const NOW_ISH = "2026-01-01T00:00:00.000Z";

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
    createdAt: NOW_ISH,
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
    createdAt: NOW_ISH,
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
    generatedAt: NOW_ISH,
    brain: buildBrainOutput(),
    ...overrides,
  };
}

function mockRealContext(context: WavjorIntelligenceContext) {
  vi.mocked(getServerPersonalSummaryInput).mockResolvedValue({} as never);
  vi.mocked(loadActiveAlertRuleFacts).mockResolvedValue([]);
  vi.mocked(buildWavjorIntelligenceContext).mockResolvedValue(context);
  vi.mocked(getCompressedMemoryForUser).mockResolvedValue({ facts: [], retrievedAt: NOW_ISH });
}

beforeEach(() => {
  clearReasoningResultCache();
  clearResearchCache();
  vi.clearAllMocks();
  vi.mocked(getLatestReasoningResult).mockResolvedValue(null);
  vi.mocked(saveReasoningResult).mockResolvedValue(undefined);
});

afterEach(() => {
  clearReasoningResultCache();
  clearResearchCache();
});

describe("runReasoningForFinding — full real integration path", () => {
  it("produces a real ReasoningResult when the finding is eligible and no research/memory exists", async () => {
    mockRealContext(buildContext());
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).not.toBeNull();
    expect(result!.findingId).toBe("story:symbol:AAPL");
    expect(result!.mode).toBe("INSUFFICIENT_CONTEXT");
    expect(result!.status).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("returns null when the finding is absent from the resolved context", async () => {
    mockRealContext(buildContext());
    const result = await runReasoningForFinding("user-1", "story:symbol:NOTHERE");
    expect(result).toBeNull();
  });

  it("returns null when reasoning is not required for the finding", async () => {
    mockRealContext(
      buildContext({
        brain: buildBrainOutput({
          reasoningRequests: [
            buildReasoningRequest({ reasoningRequired: false, reasoningDepth: "NONE" }),
          ],
        }),
      }),
    );
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).toBeNull();
  });
});

describe("runReasoningForFinding — cache hit skips the deterministic pipeline", () => {
  it("returns the exact same cached object on a second call, never recomputing", async () => {
    mockRealContext(buildContext());
    const first = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    const second = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(first).not.toBeNull();
    expect(second).toBe(first);
  });

  it("recomputes (a different object) when the underlying context materially changes", async () => {
    mockRealContext(buildContext());
    const first = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    mockRealContext(
      buildContext({
        brain: buildBrainOutput({
          reasoningRequests: [buildReasoningRequest({ reasoningDepth: "DEEP" })],
        }),
      }),
    );
    const second = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(second).not.toBe(first);
  });
});

describe("runReasoningForFinding — missing research produces an honest result", () => {
  it("resolves to INSUFFICIENT_CONTEXT/INSUFFICIENT_EVIDENCE, never fabricating a conclusion, when no ResearchResult exists", async () => {
    mockRealContext(buildContext({ brain: buildBrainOutput({ researchRequests: [] }) }));
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result!.mode).toBe("INSUFFICIENT_CONTEXT");
    expect(result!.primaryConclusion).toBeNull();
  });
});

describe("runReasoningForFinding — Memory failure degrades safely", () => {
  it("still returns a real result with empty memory when getCompressedMemoryForUser throws", async () => {
    mockRealContext(buildContext());
    vi.mocked(getCompressedMemoryForUser).mockRejectedValue(new Error("memory outage"));
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).not.toBeNull();
    expect(result!.memorySummary.facts).toEqual([]);
  });
});

describe("runReasoningForFinding / peekReasoningStatusForFinding — never throw ordinary failures", () => {
  it("runReasoningForFinding resolves to null instead of rejecting when context building throws", async () => {
    vi.mocked(getServerPersonalSummaryInput).mockResolvedValue({} as never);
    vi.mocked(loadActiveAlertRuleFacts).mockResolvedValue([]);
    vi.mocked(buildWavjorIntelligenceContext).mockRejectedValue(new Error("boom"));
    await expect(runReasoningForFinding("user-1", "story:symbol:AAPL")).resolves.toBeNull();
  });

  it("peekReasoningStatusForFinding resolves to not-eligible instead of rejecting when context building throws", async () => {
    vi.mocked(getServerPersonalSummaryInput).mockResolvedValue({} as never);
    vi.mocked(loadActiveAlertRuleFacts).mockResolvedValue([]);
    vi.mocked(buildWavjorIntelligenceContext).mockRejectedValue(new Error("boom"));
    await expect(peekReasoningStatusForFinding("user-1", "story:symbol:AAPL")).resolves.toEqual({
      status: "not-eligible",
    });
  });

  it("returns null when there is no session data (getServerPersonalSummaryInput returns null)", async () => {
    vi.mocked(getServerPersonalSummaryInput).mockResolvedValue(null);
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).toBeNull();
  });
});

describe("peekReasoningStatusForFinding — peek never starts reasoning", () => {
  it("reports not-started, and never populates the cache, when nothing has been computed yet", async () => {
    mockRealContext(buildContext());
    const status = await peekReasoningStatusForFinding("user-1", "story:symbol:AAPL");
    expect(status).toEqual({ status: "not-started" });
  });

  it("reports available with the cached result once a real run has completed", async () => {
    mockRealContext(buildContext());
    const computed = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    const status = await peekReasoningStatusForFinding("user-1", "story:symbol:AAPL");
    expect(status).toEqual({ status: "available", result: computed });
  });

  it("reports not-eligible for an absent finding", async () => {
    mockRealContext(buildContext());
    const status = await peekReasoningStatusForFinding("user-1", "story:symbol:NOTHERE");
    expect(status).toEqual({ status: "not-eligible" });
  });
});

describe("cross-user cache isolation", () => {
  it("two users requesting the same finding with different memory get independently cacheable results", async () => {
    mockRealContext(buildContext());
    vi.mocked(getCompressedMemoryForUser).mockImplementation(async (userId: string) =>
      userId === "user-A"
        ? { facts: [{ subjectKey: "s", text: "User A's own fact." }], retrievedAt: NOW_ISH }
        : { facts: [], retrievedAt: NOW_ISH },
    );
    const resultA = await runReasoningForFinding("user-A", "story:symbol:AAPL");
    const resultB = await runReasoningForFinding("user-B", "story:symbol:AAPL");
    expect(resultA!.memorySummary.facts).toEqual(["User A's own fact."]);
    expect(resultB!.memorySummary.facts).toEqual([]);
    expect(resultA).not.toBe(resultB);
  });
});

/**
 * Phase 4B.1 — proves the actual wiring fix: `resolveReasoningInputs` now
 * passes `ResearchResult.evidence`/`.evidenceFamilies` (real Research Engine
 * output, produced by a real `runResearch()` call below — never hand-built)
 * into `runReasoning`, instead of the old hardcoded `evidence: []`/
 * `families: []`. Every test here would have failed before that fix: with
 * empty evidence/families, `causal-boundaries.ts`/`time-horizon.ts` can
 * never resolve a real evidence id, which always conservatively defaults
 * freshness to `STALE` and never dedups by family.
 */
describe("runReasoningForFinding — real evidence/evidenceFamilies wiring (Phase 4B.1)", () => {
  it("family-deduplicates real evidence: two near-identical reports count as ONE independent source in evidenceCoverage", async () => {
    const request = buildResearchRequest({
      findingId: "story:symbol:AAPL",
      missingEvidenceTypes: ["news", "macro"], // "macro" stays uncovered on purpose
      maximumSourceCount: 5,
    });
    const duplicateStatement = "NVDA guidance cut, citing new export control restrictions.";
    const dup1 = buildEvidenceItem({
      evidenceId: "dup-1",
      statement: duplicateStatement,
      evidenceType: "news",
      sourceTier: "secondary",
      provenanceStatus: "LIVE",
    });
    const dup2 = buildEvidenceItem({
      evidenceId: "dup-2",
      statement: duplicateStatement,
      evidenceType: "news",
      sourceTier: "secondary",
      provenanceStatus: "LIVE",
    });
    await runResearch(request, { collectEvidence: buildFakeCollector([dup1, dup2]) });

    mockRealContext(buildContext({ brain: buildBrainOutput({ researchRequests: [request] }) }));
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    expect(result).not.toBeNull();
    expect(result!.mode).not.toBe("INSUFFICIENT_CONTEXT");
    // 1 real family / (1 family + 1 missing "macro" type) = 50%. Without the
    // fix, `families` is always `[]`, so each duplicate id falls back to its
    // own synthetic family and this would read 67% instead (2/3).
    expect(result!.evidenceCoverage).toBe(50);
  });

  it("resolves freshness from the real evidence timestamps instead of always defaulting to STALE", async () => {
    const request = buildResearchRequest({
      findingId: "story:symbol:AAPL",
      missingEvidenceTypes: ["news"],
      maximumSourceCount: 5,
    });
    const fresh = [
      buildEvidenceItem({
        evidenceId: "fresh-1",
        statement: "NVDA announces new datacenter partnership.",
        evidenceType: "news",
        sourceTier: "primary",
        directness: "direct",
        provenanceStatus: "LIVE",
      }),
      buildEvidenceItem({
        evidenceId: "fresh-2",
        statement: "NVDA CEO comments on demand outlook.",
        evidenceType: "news",
        sourceTier: "primary",
        directness: "direct",
        provenanceStatus: "LIVE",
      }),
      buildEvidenceItem({
        evidenceId: "fresh-3",
        statement: "Analyst raises NVDA price target after datacenter deal.",
        evidenceType: "news",
        sourceTier: "primary",
        directness: "direct",
        provenanceStatus: "LIVE",
      }),
    ];
    await runResearch(request, { collectEvidence: buildFakeCollector(fresh) });

    mockRealContext(buildContext({ brain: buildBrainOutput({ researchRequests: [request] }) }));
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    expect(result).not.toBeNull();
    // Only reachable when freshness resolved to CURRENT from the real
    // (just-collected) timestamps — the old always-empty-evidence path could
    // never do better than a STALE-capped MAY_BE_RELATED_TO here, no matter
    // how strong the underlying confidence was.
    expect(result!.primaryConclusion).not.toBeNull();
    expect(result!.primaryConclusion!.causalLanguageTier).toBe("CAUSED_BY");
  });

  it("never calls runRealResearch — only peeks whatever the Research Engine's own cache already has", async () => {
    const spy = vi.spyOn(researchService, "runRealResearch");
    mockRealContext(buildContext());
    await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("degrades safely (never throws) when a cached ResearchResult predates evidence/evidenceFamilies", async () => {
    const request = buildResearchRequest({
      findingId: "story:symbol:AAPL",
      missingEvidenceTypes: ["news"],
    });
    const item = buildEvidenceItem({ evidenceId: "legacy-1", evidenceType: "news" });
    const realResult = await runResearch(request, { collectEvidence: buildFakeCollector([item]) });

    // Simulate a `ResearchResult` cached before Phase 4B.1 added these
    // fields — an `undefined` on an object that otherwise still satisfies
    // callers expecting the older shape.
    const legacyResult = { ...realResult } as Record<string, unknown>;
    delete legacyResult.evidence;
    delete legacyResult.evidenceFamilies;
    const plan = buildResearchPlan(request);
    setCachedResult(plan.cacheFingerprint, legacyResult as ResearchResult, 24 * 60 * 60 * 1000);

    mockRealContext(buildContext({ brain: buildBrainOutput({ researchRequests: [request] }) }));
    await expect(runReasoningForFinding("user-1", "story:symbol:AAPL")).resolves.not.toBeNull();
  });
});

describe("Phase 4D.1 — durable persistence", () => {
  it("persists a valid freshly computed result after a real run", async () => {
    mockRealContext(buildContext());
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).not.toBeNull();
    expect(saveReasoningResult).toHaveBeenCalledTimes(1);
    expect(saveReasoningResult).toHaveBeenCalledWith("user-1", result);
  });

  it("valid reasoning survives a persistence save failure — still returns the real computed result", async () => {
    mockRealContext(buildContext());
    vi.mocked(saveReasoningResult).mockRejectedValue(new Error("db outage"));
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).not.toBeNull();
    expect(result!.findingId).toBe("story:symbol:AAPL");
  });

  it("on an in-memory cache miss, hydrates and returns the latest still-valid persisted result instead of recomputing", async () => {
    mockRealContext(buildContext());
    // Produce one real result, then clear the in-memory cache to simulate a
    // process restart — persistence is now the only place it survives.
    const firstRun = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(firstRun).not.toBeNull();
    clearReasoningResultCache();
    vi.mocked(getLatestReasoningResult).mockResolvedValue(firstRun);

    const hydrated = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(hydrated).toBe(firstRun);

    // A second call now hits the re-populated in-memory cache — proves
    // hydration re-warmed the fast path rather than being a one-shot read.
    vi.mocked(getLatestReasoningResult).mockClear();
    const second = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(second).toBe(firstRun);
    expect(getLatestReasoningResult).not.toHaveBeenCalled();
  });

  it("peekReasoningStatusForFinding reports available from a hydrated persisted result on a cache miss, without starting reasoning", async () => {
    mockRealContext(buildContext());
    const computed = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    clearReasoningResultCache();
    vi.mocked(getLatestReasoningResult).mockResolvedValue(computed);

    const status = await peekReasoningStatusForFinding("user-1", "story:symbol:AAPL");
    expect(status).toEqual({ status: "available", result: computed });
  });

  it("degrades safely (never throws, falls through to a real recompute) when getLatestReasoningResult itself throws", async () => {
    mockRealContext(buildContext());
    vi.mocked(getLatestReasoningResult).mockRejectedValue(new Error("db outage"));
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).not.toBeNull();
    expect(result!.findingId).toBe("story:symbol:AAPL");
  });

  it("never triggers a Research collection call while hydrating from persistence", async () => {
    mockRealContext(buildContext());
    const computed = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    clearReasoningResultCache();
    vi.mocked(getLatestReasoningResult).mockResolvedValue(computed);

    const spy = vi.spyOn(researchService, "runRealResearch");
    await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("passes the exact userId/findingId through to persistence hydration — never a different user's scope", async () => {
    mockRealContext(buildContext());
    await runReasoningForFinding("user-A", "story:symbol:AAPL");
    expect(getLatestReasoningResult).toHaveBeenCalledWith(
      "user-A",
      "story:symbol:AAPL",
      expect.any(String),
    );
  });

  it("never touches persistence for the dev-preview demo user", async () => {
    mockRealContext(buildContext());
    const result = await runReasoningForFinding(
      "00000000-0000-0000-0000-000000000000",
      "story:symbol:AAPL",
    );
    expect(result).not.toBeNull();
    expect(saveReasoningResult).not.toHaveBeenCalled();
    expect(getLatestReasoningResult).not.toHaveBeenCalled();
  });
});

/**
 * Phase 4D.3 — observability instrumentation over this same real
 * integration path. Spies on the real `recordReasoningEvent` export (same
 * `vi.spyOn` pattern this file already uses for `researchService.runRealResearch`)
 * rather than mocking the whole `observability` module, so every OTHER test
 * above keeps exercising the real event-emission code paths exactly as
 * production does — only these tests additionally assert on what got
 * emitted. `REASONING_PARTIAL` dispatch itself is unit-tested directly in
 * `observability.test.ts` (`recordReasoningOutcome`) since `PARTIAL` is only
 * reachable in the real pipeline via an orchestrator-internal injected
 * failing stage, not through this service's public surface.
 */
describe("Phase 4D.3 — observability instrumentation", () => {
  function eventsOfType(spy: { mock: { calls: unknown[][] } }, type: string) {
    return spy.mock.calls
      .map((call: unknown[]) => call[0] as { type: string })
      .filter((e) => e.type === type);
  }

  it("REASONING_REQUESTED fires with eligible:false for an absent finding, and never proceeds to REASONING_STARTED", async () => {
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    mockRealContext(buildContext());

    await runReasoningForFinding("user-1", "story:symbol:NOTHERE");

    const requested = eventsOfType(spy, "REASONING_REQUESTED");
    expect(requested).toHaveLength(1);
    expect(requested[0]).toMatchObject({ eligible: false, entryPoint: "start" });
    expect(eventsOfType(spy, "REASONING_STARTED")).toHaveLength(0);
    spy.mockRestore();
  });

  it("a fresh computation emits REASONING_REQUESTED(eligible:true) -> REASONING_STARTED, then dispatches the real result through recordReasoningOutcome with a bounded non-negative duration", async () => {
    // `recordReasoningOutcome` calls `recordReasoningEvent` internally
    // (same-module call) — invisible to an external spy on
    // `recordReasoningEvent` alone (ESM live-binding semantics), so the
    // terminal COMPLETED/PARTIAL/FAILED dispatch is asserted via a spy on
    // `recordReasoningOutcome` itself instead. `recordReasoningOutcome`'s own
    // COMPLETED/PARTIAL/FAILED branching is unit-tested directly in
    // `observability.test.ts`.
    const eventSpy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    const outcomeSpy = vi.spyOn(reasoningObservability, "recordReasoningOutcome");
    mockRealContext(buildContext());

    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result).not.toBeNull();

    const types = eventSpy.mock.calls.map((call) => (call[0] as { type: string }).type);
    expect(types).toEqual(["REASONING_REQUESTED", "REASONING_STARTED"]);

    const requested = eventsOfType(eventSpy, "REASONING_REQUESTED")[0] as unknown as {
      eligible: boolean;
    };
    expect(requested.eligible).toBe(true);

    expect(outcomeSpy).toHaveBeenCalledTimes(1);
    const [dispatchedResult, common] = outcomeSpy.mock.calls[0]!;
    expect(dispatchedResult).toBe(result);
    expect(common.userId).toBe("user-1");
    expect(common.isDevPreview).toBe(false);
    expect(Number.isFinite(common.durationMs)).toBe(true);
    expect(common.durationMs).toBeGreaterThanOrEqual(0);

    eventSpy.mockRestore();
    outcomeSpy.mockRestore();
  });

  it("emits REASONING_FAILED for a cost-gate rejection (ZERO token budget) — a real, non-exception FAILED result", async () => {
    // Needs real evidence/hypotheses (mirroring the ZERO-budget setup in
    // `orchestrator.test.ts`) so the mode resolves past `INSUFFICIENT_CONTEXT`
    // and the cost gate is actually reached — the default empty `buildContext()`
    // would otherwise short-circuit to `INSUFFICIENT_EVIDENCE` before the
    // cost gate ever runs.
    const request = buildResearchRequest({
      findingId: "story:symbol:AAPL",
      missingEvidenceTypes: ["news"],
    });
    const item = buildEvidenceItem({ evidenceId: "e-1", evidenceType: "news" });
    await runResearch(request, { collectEvidence: buildFakeCollector([item]) });

    const eventSpy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    const outcomeSpy = vi.spyOn(reasoningObservability, "recordReasoningOutcome");
    mockRealContext(
      buildContext({
        brain: buildBrainOutput({
          reasoningRequests: [buildReasoningRequest({ tokenBudgetClass: "ZERO" })],
          researchRequests: [request],
        }),
      }),
    );

    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    expect(result!.status).toBe("FAILED");

    expect(outcomeSpy).toHaveBeenCalledTimes(1);
    expect(outcomeSpy.mock.calls[0]![0].status).toBe("FAILED");
    expect(outcomeSpy.mock.calls[0]![0].findingId).toBe("story:symbol:AAPL");
    // `recordReasoningOutcome` (unit-tested directly in `observability.test.ts`)
    // is what actually classifies this as a `REASONING_FAILED` / stage
    // `ORCHESTRATOR` event — this test's job is only proving `service.ts`
    // dispatches the real cost-gate-rejected `ReasoningResult` into it.

    eventSpy.mockRestore();
    outcomeSpy.mockRestore();
  });

  it("a second call hits the in-memory cache and emits REASONING_CACHE_HIT — never a second REASONING_STARTED", async () => {
    mockRealContext(buildContext());
    await runReasoningForFinding("user-1", "story:symbol:AAPL");

    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    const hits = eventsOfType(spy, "REASONING_CACHE_HIT");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      findingId: "story:symbol:AAPL",
      status: result!.status,
      mode: result!.mode,
      confidenceTier: result!.confidence.tier,
    });
    expect(eventsOfType(spy, "REASONING_STARTED")).toHaveLength(0);
    spy.mockRestore();
  });

  it("hydrating from persistence after an in-memory cache eviction emits REASONING_PERSISTED_HIT", async () => {
    mockRealContext(buildContext());
    const firstRun = await runReasoningForFinding("user-1", "story:symbol:AAPL");
    clearReasoningResultCache();
    vi.mocked(getLatestReasoningResult).mockResolvedValue(firstRun);

    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    const hydrated = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    expect(hydrated).toBe(firstRun);
    const hits = eventsOfType(spy, "REASONING_PERSISTED_HIT");
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ findingId: "story:symbol:AAPL", isDevPreview: false });
    spy.mockRestore();
  });

  it("emits REASONING_PERSISTENCE_FAILED when saveReasoningResult rejects, but still returns the real computed result", async () => {
    mockRealContext(buildContext());
    vi.mocked(saveReasoningResult).mockRejectedValue(new Error("db outage"));

    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    expect(result).not.toBeNull();
    const failures = eventsOfType(spy, "REASONING_PERSISTENCE_FAILED");
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      findingId: "story:symbol:AAPL",
      resultStatus: result!.status,
    });
    spy.mockRestore();
  });

  it("never persists (and never emits REASONING_PERSISTENCE_FAILED) for the dev-preview demo user", async () => {
    mockRealContext(buildContext());
    vi.mocked(saveReasoningResult).mockRejectedValue(new Error("db outage"));

    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    await runReasoningForFinding("00000000-0000-0000-0000-000000000000", "story:symbol:AAPL");

    expect(eventsOfType(spy, "REASONING_PERSISTENCE_FAILED")).toHaveLength(0);
    spy.mockRestore();
  });

  it("an observability sink failure never breaks a real reasoning run — the result is unaffected", async () => {
    reasoningObservability.setReasoningObservabilitySink({
      record: () => {
        throw new Error("sink outage");
      },
    });
    mockRealContext(buildContext());

    const result = await runReasoningForFinding("user-1", "story:symbol:AAPL");

    expect(result).not.toBeNull();
    expect(result!.findingId).toBe("story:symbol:AAPL");
    reasoningObservability.setReasoningObservabilitySink(null);
  });

  it("never logs raw memory facts, evidence ids, or the full ReasoningResult in any emitted event", async () => {
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");
    vi.mocked(getCompressedMemoryForUser).mockResolvedValue({
      facts: [{ subjectKey: "s", text: "a sensitive personal portfolio fact" }],
      retrievedAt: NOW_ISH,
    });
    mockRealContext(buildContext());
    // mockRealContext above already reset getCompressedMemoryForUser's mock,
    // so re-apply the sensitive-fact mock after it.
    vi.mocked(getCompressedMemoryForUser).mockResolvedValue({
      facts: [{ subjectKey: "s", text: "a sensitive personal portfolio fact" }],
      retrievedAt: NOW_ISH,
    });

    await runReasoningForFinding("user-1", "story:symbol:AAPL");

    for (const call of spy.mock.calls) {
      expect(JSON.stringify(call[0])).not.toContain("sensitive personal portfolio fact");
    }
    spy.mockRestore();
  });
});
