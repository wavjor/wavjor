import { beforeEach, describe, expect, it } from "vitest";
import {
  compressReasoningFindings,
  compressResearchFindings,
} from "@/features/intelligence-engine/service";
import { clearResearchCache } from "@/features/research-engine/cache";
import { runResearch } from "@/features/research-engine/orchestrator";
import {
  buildEvidenceItem,
  buildFakeCollector,
  buildResearchRequest,
} from "@/features/research-engine/test-fixtures";
import {
  clearReasoningResultCache,
  computeReasoningCacheFingerprint,
  setCachedReasoningResult,
} from "@/features/reasoning-engine/cache";
import { DETERMINISTIC_VERSION } from "@/features/reasoning-engine/result-builder";
import type {
  BrainOutput,
  RankedFinding,
  ReasoningRequest,
} from "@/features/intelligence-engine/brain/types";
import type { ResearchRequest } from "@/features/research-engine/types";
import type {
  IntelligenceStory,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type { ReasoningResult } from "@/features/reasoning-engine/types";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";

const NOW = "2026-01-01T00:00:00.000Z";

function buildBrainOutput(researchRequests: ResearchRequest[]): BrainOutput {
  return {
    compoundFindings: [],
    conflictFindings: [],
    ranked: [],
    evidenceGraph: { nodes: [], edges: [] },
    reasoningRequests: [],
    researchRequests,
    decisions: [],
    hypothesesByFinding: {},
    nextConsideration: null,
    relevanceAdjustments: [],
  };
}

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

function buildReasoningContext(reasoningRequests: ReasoningRequest[]): WavjorIntelligenceContext {
  const ranked: RankedFinding = {
    id: "story:symbol:AAPL",
    kind: "story",
    finding: buildStory(),
    importance: 70,
    suppressed: false,
  };
  return {
    stories: [buildStory()],
    signals: [],
    generatedAt: NOW,
    brain: {
      ...buildBrainOutput([]),
      ranked: [ranked],
      reasoningRequests,
    },
  };
}

function buildMemory(overrides: Partial<CompressedMemoryContext> = {}): CompressedMemoryContext {
  return { facts: [], retrievedAt: NOW, ...overrides };
}

function buildReasoningResult(overrides: Partial<ReasoningResult> = {}): ReasoningResult {
  return {
    reasoningId: "r1",
    requestId: "story:symbol:AAPL",
    findingId: "story:symbol:AAPL",
    mode: "STANDARD",
    status: "COMPLETED",
    primaryConclusion: {
      hypothesisId: "h1",
      category: "sector-movement",
      statement: "Broad sector rotation, not company-specific news.",
      causalLanguageTier: "CONSISTENT_WITH",
      status: "SUPPORTED",
      evidenceIds: [],
      contradictionIds: [],
    },
    alternativeConclusions: [
      {
        hypothesisId: "h2",
        category: "earnings-related-event",
        statement: "An earnings-related move.",
        causalLanguageTier: "MAY_BE_RELATED_TO",
        status: "PLAUSIBLE",
        evidenceIds: [],
        contradictionIds: [],
      },
      {
        hypothesisId: "h3",
        category: "macro-event",
        statement: "Broad market-wide risk-off move.",
        causalLanguageTier: "MAY_BE_RELATED_TO",
        status: "PLAUSIBLE",
        evidenceIds: [],
        contradictionIds: [],
      },
      {
        hypothesisId: "h4",
        category: "technical-liquidity-movement",
        statement: "A technical pullback after a run-up.",
        causalLanguageTier: "MAY_BE_RELATED_TO",
        status: "WEAK",
        evidenceIds: [],
        contradictionIds: [],
      },
    ],
    rejectedConclusions: [],
    unresolvedQuestions: ["Is this sector-wide or company-specific?"],
    scenarios: [],
    evidenceCoverage: 60,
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
        primaryConclusionResearchConfidence: 55,
        evidenceCoverage: 60,
        contradictionPenalty: 0,
        competingHypothesisPenalty: 10,
        memoryCorroboration: "NONE",
      },
    },
    uncertainty: {
      level: "MODERATE",
      reasons: ["Multiple plausible explanations."],
      missingEvidence: [],
    },
    missingEvidence: [],
    nextConsideration: {
      headline: "Watch sector peers.",
      rationale: "Confirms or rejects sector-wide move.",
    },
    researchNeeded: null,
    generatedAt: NOW,
    expiresAt: "2026-01-01T06:00:00.000Z",
    cacheFingerprint: "reasoning:test",
    deterministicVersion: DETERMINISTIC_VERSION,
    failureMetadata: null,
    ...overrides,
  };
}

/**
 * Phase 2C.3 — proves "same ResearchResult used by Dashboard and Ask
 * Wavjor": `compressResearchFindings()` is the one function that folds
 * research into Ask Wavjor's `PersonalIntelligenceContext`
 * (`buildIntelligenceContextSummaries()`), and it reads from the exact same
 * Research Engine cache (`peekCachedResearchResult()`,
 * `research-engine/cache.ts`) the Dashboard's own
 * `getResearchStatusForFindingAction()` reads from — never a second,
 * independently-computed research result.
 */
describe("compressResearchFindings (Phase 2C.3 — Ask Wavjor reads the Dashboard's own cached ResearchResult)", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("returns [] when the Brain produced no research requests at all", () => {
    expect(compressResearchFindings(buildBrainOutput([]))).toEqual([]);
  });

  it("skips a request the Brain marked researchRequired: false — never researches on Ask Wavjor's behalf", () => {
    const notRequired = buildResearchRequest({
      findingId: "not-required",
      researchRequired: false,
    });
    expect(compressResearchFindings(buildBrainOutput([notRequired]))).toEqual([]);
  });

  it("skips a researchRequired finding that has no cached result yet — never triggers research itself", () => {
    const neverResearched = buildResearchRequest({ findingId: "never-researched" });
    expect(compressResearchFindings(buildBrainOutput([neverResearched]))).toEqual([]);
  });

  it("reflects the EXACT same ResearchResult the Dashboard/drawer would read for an already-researched finding", async () => {
    const request = buildResearchRequest({
      findingId: "already-researched",
      missingEvidenceTypes: ["news"],
    });
    const produced = await runResearch(request, {
      collectEvidence: buildFakeCollector([
        buildEvidenceItem({ evidenceType: "news", sourceTier: "primary" }),
        buildEvidenceItem({ evidenceType: "news" }),
      ]),
    });

    const [compressed] = compressResearchFindings(buildBrainOutput([request]));

    expect(compressed).toBeDefined();
    expect(compressed.findingId).toBe("already-researched");
    expect(compressed.question).toBe(produced.question);
    expect(compressed.status).toBe(produced.status);
    expect(compressed.confidenceTier).toBe(produced.confidence.tier);
    expect(compressed.evidenceSummary).toBe(produced.evidenceSummary);
    expect(compressed.sourceCount).toBe(produced.sourceCount);
    expect(compressed.independentSourceCount).toBe(produced.independentSourceCount);
    expect(compressed.contradictionCount).toBe(produced.contradictions.length);
    expect(compressed.hypothesisCount).toBe(produced.hypotheses.length);
  });

  it("never carries a raw evidence item, evidence id, or connector payload — compressed summary only", async () => {
    const request = buildResearchRequest({
      findingId: "compressed-only",
      missingEvidenceTypes: ["news"],
    });
    await runResearch(request, {
      collectEvidence: buildFakeCollector([buildEvidenceItem({ evidenceType: "news" })]),
    });

    const [compressed] = compressResearchFindings(buildBrainOutput([request]));
    const keys = Object.keys(compressed);
    expect(keys).toEqual([
      "findingId",
      "question",
      "status",
      "confidenceTier",
      "evidenceSummary",
      "sourceCount",
      "independentSourceCount",
      "contradictionCount",
      "hypothesisCount",
    ]);
  });
});

/**
 * Phase 4C — same "Ask Wavjor reads the Dashboard's own cache" proof as
 * `compressResearchFindings` above, but for the Reasoning Engine:
 * `compressReasoningFindings()` peeks the exact same cache
 * (`reasoning-engine/cache.ts`'s `peekCachedReasoningResult`, via
 * `reasoning-engine/availability.ts`) the Dashboard's own
 * `getReasoningStatusForFindingAction()`/`ReasoningPanel` read from — never a
 * second, independently-computed reasoning result, and never triggers a run
 * itself.
 */
describe("compressReasoningFindings (Phase 4C — Ask Wavjor reads the Dashboard's own cached ReasoningResult)", () => {
  beforeEach(() => {
    clearReasoningResultCache();
  });

  it("returns [] when the Brain produced no reasoning requests at all", () => {
    expect(compressReasoningFindings(buildReasoningContext([]), buildMemory())).toEqual([]);
  });

  it("skips a request the Brain marked reasoningRequired: false — never reasons on Ask Wavjor's behalf", () => {
    const notRequired = buildReasoningRequest({
      findingId: "not-required",
      reasoningRequired: false,
      reasoningDepth: "NONE",
    });
    expect(compressReasoningFindings(buildReasoningContext([notRequired]), buildMemory())).toEqual(
      [],
    );
  });

  it("skips a reasoningRequired finding that has no cached result yet — never triggers reasoning itself", () => {
    const neverReasoned = buildReasoningRequest({ findingId: "story:symbol:AAPL" });
    expect(
      compressReasoningFindings(buildReasoningContext([neverReasoned]), buildMemory()),
    ).toEqual([]);
  });

  it("reflects the EXACT same cached ReasoningResult the Dashboard/drawer would read, bounded to 2 alternative conclusions", () => {
    const request = buildReasoningRequest();
    const context = buildReasoningContext([request]);
    const memory = buildMemory();
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: "story:symbol:AAPL",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    const produced = buildReasoningResult();
    setCachedReasoningResult(fingerprint, produced, 60_000);

    const [compressed] = compressReasoningFindings(context, memory);

    expect(compressed).toEqual({
      findingId: "story:symbol:AAPL",
      status: "COMPLETED",
      primaryConclusion: "Broad sector rotation, not company-specific news.",
      alternativeConclusions: ["An earnings-related move.", "Broad market-wide risk-off move."],
      confidenceTier: "MODERATE",
      uncertaintyLevel: "MODERATE",
      timeHorizon: "SHORT_TERM",
      nextConsideration: {
        headline: "Watch sector peers.",
        rationale: "Confirms or rejects sector-wide move.",
      },
    });
  });

  it("reports primaryConclusion: null honestly when the cached result has no supported primary conclusion — never fabricates one", () => {
    const request = buildReasoningRequest();
    const context = buildReasoningContext([request]);
    const memory = buildMemory();
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: "story:symbol:AAPL",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    setCachedReasoningResult(
      fingerprint,
      buildReasoningResult({ status: "CONFLICTING_EVIDENCE", primaryConclusion: null }),
      60_000,
    );

    const [compressed] = compressReasoningFindings(context, memory);
    expect(compressed.primaryConclusion).toBeNull();
    expect(compressed.status).toBe("CONFLICTING_EVIDENCE");
  });

  it("never carries a raw evidence id, memory summary, or cache fingerprint — compressed summary only", () => {
    const request = buildReasoningRequest();
    const context = buildReasoningContext([request]);
    const memory = buildMemory();
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: "story:symbol:AAPL",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: [],
    });
    setCachedReasoningResult(fingerprint, buildReasoningResult(), 60_000);

    const [compressed] = compressReasoningFindings(context, memory);
    expect(Object.keys(compressed)).toEqual([
      "findingId",
      "status",
      "primaryConclusion",
      "alternativeConclusions",
      "confidenceTier",
      "uncertaintyLevel",
      "timeHorizon",
      "nextConsideration",
    ]);
  });

  it("a stale memory context misses the cache entry keyed to the real memory — same fingerprint discipline as the Dashboard's own peek", () => {
    const request = buildReasoningRequest();
    const context = buildReasoningContext([request]);
    const fingerprint = computeReasoningCacheFingerprint({
      findingId: "story:symbol:AAPL",
      reasoningDepth: "STANDARD",
      researchCacheFingerprint: null,
      memoryFacts: ["Real fact."],
    });
    setCachedReasoningResult(fingerprint, buildReasoningResult(), 60_000);

    const staleMemory = buildMemory({ facts: [{ subjectKey: "s", text: "Different fact." }] });
    expect(compressReasoningFindings(context, staleMemory)).toEqual([]);
  });
});
