import type {
  Contradiction,
  EvidenceFamily,
  EvidenceItem,
  RankedEvidenceItem,
  ResearchHypothesis,
  ResearchResult,
} from "@/features/research-engine/types";
import type { ReasoningRequest } from "@/features/intelligence-engine/brain/types";
import type {
  CompressedMemoryContext,
  CompressedMemoryFact,
} from "@/features/memory-engine/context";
import type {
  ReasoningFindingSummary,
  ReasoningHypothesis,
} from "@/features/reasoning-engine/types";

/**
 * Test-only fixture builders for the Reasoning Engine — never imported by
 * production code. Mirrors `research-engine/test-fixtures.ts`'s own
 * conventions, kept local (not cross-imported) so this feature has zero
 * dependency on another feature's test internals, matching
 * `memory-engine/dedup.ts`'s own documented reasoning for keeping a small
 * local utility local rather than reaching into a sibling feature.
 */

/** A single shared literal timestamp — every fixture that doesn't override its own time field shares this exact instant, so freshness/time-horizon tests can reason about explicit day offsets from a known point rather than real wall-clock time. */
export const FIXED_TIMESTAMP = "2026-01-01T00:00:00.000Z";

let evidenceCounter = 0;

/**
 * Defaults to a primary, direct, currently-fresh, high-quality-news item —
 * a "clean" baseline that trips none of `causal-boundaries.ts`'s rules
 * unless a test deliberately overrides a field to exercise one.
 */
export function buildEvidenceItem(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  evidenceCounter += 1;
  return {
    evidenceId: `test-evidence-${evidenceCounter}`,
    sourceId: "test-source",
    sourceClass: "high-quality-news",
    sourceUrl: "https://example.com/article",
    title: "Test headline",
    statement: "Test statement.",
    publishedAt: FIXED_TIMESTAMP,
    retrievedAt: FIXED_TIMESTAMP,
    entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    evidenceType: "news",
    directness: "direct",
    sourceTier: "primary",
    provenanceStatus: "LIVE",
    sourceAuthorityTier: 1,
    contentFingerprint: `content-fingerprint-${evidenceCounter}`,
    ...overrides,
  };
}

let hypothesisCounter = 0;

/** Defaults to a well-supported, single-item `company-specific-event` hypothesis at confidence 70 — a clean SUPPORTED-track baseline. */
export function buildResearchHypothesis(
  overrides: Partial<ResearchHypothesis> = {},
): ResearchHypothesis {
  hypothesisCounter += 1;
  return {
    hypothesisId: `test-hypothesis-${hypothesisCounter}`,
    findingId: "test-finding-1",
    statement: "Test hypothesis statement.",
    supportingEvidenceIds: ["test-evidence-1"],
    conflictingEvidenceIds: [],
    missingEvidenceTypes: [],
    confidence: 70,
    status: "SUPPORTED",
    requiresResearch: false,
    category: "company-specific-event",
    provenance: { ruleId: "test-rule", generatedAt: FIXED_TIMESTAMP },
    ...overrides,
  };
}

let contradictionCounter = 0;

export function buildContradiction(overrides: Partial<Contradiction> = {}): Contradiction {
  contradictionCounter += 1;
  return {
    contradictionId: `test-contradiction-${contradictionCounter}`,
    kind: "direct",
    evidenceIds: ["test-evidence-1", "test-evidence-2"],
    description: "Source A states one claim; source B states the opposite.",
    ...overrides,
  };
}

let familyCounter = 0;

export function buildEvidenceFamily(overrides: Partial<EvidenceFamily> = {}): EvidenceFamily {
  familyCounter += 1;
  return {
    familyId: `test-family-${familyCounter}`,
    canonicalEvidenceId: "test-evidence-1",
    memberEvidenceIds: ["test-evidence-1"],
    reason: "single-item-family",
    canonicalSelectionReason: "only member",
    contributesIndependentSource: true,
    ...overrides,
  };
}

/** One singleton family per evidence id — the common case for tests that don't care about deduplication specifically. */
export function buildFamiliesForEvidence(evidenceIds: string[]): EvidenceFamily[] {
  return evidenceIds.map((evidenceId) =>
    buildEvidenceFamily({
      familyId: `family:${evidenceId}`,
      canonicalEvidenceId: evidenceId,
      memberEvidenceIds: [evidenceId],
    }),
  );
}

export function buildRankedEvidenceItem(
  overrides: Partial<RankedEvidenceItem> = {},
): RankedEvidenceItem {
  return {
    evidenceId: "test-evidence-1",
    rank: 1,
    score: 70,
    factors: {
      relevance: 70,
      quality: 70,
      directness: 70,
      independence: 70,
      corroboration: 40,
      freshness: 70,
    },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Phase 4A.2 fixtures — Reasoning Request / Research Result / Finding / Memory
// ---------------------------------------------------------------------------

export function buildReasoningRequest(overrides: Partial<ReasoningRequest> = {}): ReasoningRequest {
  return {
    findingId: "test-finding-1",
    reasoningRequired: true,
    reasoningDepth: "STANDARD",
    reason: "Test reasoning request.",
    evidenceIds: ["test-finding-1:evidence:0"],
    unresolvedQuestions: [],
    confidenceFloor: 60,
    tokenBudgetClass: "STANDARD",
    ...overrides,
  };
}

/** Defaults to a fresh, COMPLETED result that expires 24h after `FIXED_TIMESTAMP` — override `hypotheses`/`contradictions` to drive real comparison logic. */
export function buildResearchResult(overrides: Partial<ResearchResult> = {}): ResearchResult {
  return {
    researchId: "test-research-1",
    requestId: "test-finding-1",
    question: "What likely caused this move?",
    status: "COMPLETED",
    evidenceSummary: "Test evidence summary.",
    supportingEvidenceIds: ["test-evidence-1"],
    missingEvidenceTypes: [],
    confidence: {
      tier: "HIGH",
      factors: { evidenceCount: 1, primaryEvidenceCount: 1, directEvidenceCount: 1 },
    },
    sourceCount: 1,
    independentSourceCount: 1,
    evidence: [],
    evidenceFamilies: [],
    contradictions: [],
    hypotheses: [],
    hypothesisSummary: { kind: "insufficient-evidence" },
    rankedEvidence: [],
    advancedConfidence: null,
    generatedAt: FIXED_TIMESTAMP,
    expiresAt: new Date(Date.parse(FIXED_TIMESTAMP) + 24 * 60 * 60 * 1000).toISOString(),
    cacheFingerprint: "test-cache-fingerprint",
    costMetadata: { costClass: "LOW", sourcesCollected: 1, durationMs: 100 },
    failureMetadata: null,
    ...overrides,
  };
}

export function buildReasoningFindingSummary(
  overrides: Partial<ReasoningFindingSummary> = {},
): ReasoningFindingSummary {
  return {
    findingId: "test-finding-1",
    headline: "Test finding headline",
    summary: "Test finding summary.",
    confidence: 70,
    priorityBand: "HIGH",
    personalImpact: 60,
    direction: "negative",
    ...overrides,
  };
}

export function buildCompressedMemoryFact(
  overrides: Partial<CompressedMemoryFact> = {},
): CompressedMemoryFact {
  return {
    subjectKey: "test-subject",
    text: "Test memory fact.",
    ...overrides,
  };
}

export function buildCompressedMemoryContext(
  overrides: Partial<CompressedMemoryContext> = {},
): CompressedMemoryContext {
  return {
    facts: [],
    retrievedAt: FIXED_TIMESTAMP,
    ...overrides,
  };
}

let reasoningHypothesisCounter = 0;

/** Defaults to a clean, well-supported, uncontested, fresh SUPPORTED hypothesis — the same "clean baseline" convention `buildResearchHypothesis` uses, but for `hypothesis-comparison.ts`'s own richer output shape. */
export function buildReasoningHypothesis(
  overrides: Partial<ReasoningHypothesis> = {},
): ReasoningHypothesis {
  reasoningHypothesisCounter += 1;
  return {
    hypothesisId: `test-reasoning-hypothesis-${reasoningHypothesisCounter}`,
    category: "company-specific-event",
    statement: "Test reasoning hypothesis statement.",
    supportingEvidenceIds: ["test-evidence-1"],
    conflictingEvidenceIds: [],
    missingEvidenceTypes: [],
    evidenceCoverage: 100,
    contradictionSeverity: "NONE",
    timeHorizon: "SHORT_TERM",
    timeHorizonMismatch: false,
    freshness: "CURRENT",
    causalLanguageTier: "CAUSED_BY",
    causalReasons: [],
    researchConfidence: 80,
    status: "SUPPORTED",
    ...overrides,
  };
}
