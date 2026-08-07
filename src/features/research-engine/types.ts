import type {
  CostBudgetClass,
  Hypothesis,
  HypothesisSetSummary,
  MissingEvidenceType,
  ResearchRequest,
} from "@/features/intelligence-engine/brain/types";
import type { SignalEntity } from "@/features/intelligence-engine/types";

/**
 * Wavjor Research Engine — Phase 2A contracts.
 *
 * Phase 2A implements only: the Planner, Cost Controller, an in-memory
 * Cache, a deterministic Result Builder, and an Orchestrator skeleton wired
 * to an injected, fake in-memory evidence collector for pipeline
 * validation. No live collection, no real connectors, no Supabase, no AI —
 * see the approved Phase 2 Research Engine Architecture Review for the full
 * design this incrementally builds toward. Every type below is a deliberate
 * subset of that fuller design (never a divergent shape), so later phases
 * extend these contracts rather than replace them.
 *
 * Reuses the Intelligence Brain's own `ResearchRequest` (`features/
 * intelligence-engine/brain/types.ts`) as the sole input contract, entirely
 * unchanged — the Research Engine is a consumer of the Brain, never a
 * modifier of it.
 */

export type { ResearchRequest };

// ---------------------------------------------------------------------------
// Research Planner
// ---------------------------------------------------------------------------

/**
 * Phase 2A's supported stopping-condition shapes — parsed deterministically
 * from `ResearchRequest.stoppingCondition`'s free text where a known phrase
 * is recognized; an unrecognized phrase degrades to the safest bounded
 * default (`exhaust-available-sources`, itself still capped by
 * `ResearchPlan.maximumSourceCount` regardless of this field). Never blocks
 * planning — always resolves to exactly one of these.
 */
export type StoppingCondition =
  | { kind: "first-credible-source" }
  | { kind: "n-independent-sources"; count: number }
  | { kind: "exhaust-available-sources" };

/**
 * A minimal, provider-agnostic notion of "what kind of source" — Phase 2A
 * never resolves an actual connector against this (no Source Registry
 * exists yet). It exists so a `ResearchPlan` already carries the same
 * vocabulary Phase 2B's real Source Registry will consume, without Phase 2A
 * needing to implement that registry.
 */
export type SourceClass =
  | "regulatory-filing"
  | "company-ir"
  | "official-earnings"
  | "earnings-call-transcript"
  | "government-macro"
  | "central-bank"
  | "high-quality-news"
  | "market-data"
  | "financial-publication"
  | "social-weak-signal";

/**
 * Fixed, declared mapping — every `MissingEvidenceType` the Brain can ever
 * emit (`research-hook.ts`'s `inferMissingEvidenceTypes`) maps to exactly
 * one primary source-class family, so the Planner never has to guess which
 * kind of source a gap actually calls for.
 */
export const MISSING_EVIDENCE_SOURCE_CLASSES: Record<MissingEvidenceType, SourceClass[]> = {
  news: ["high-quality-news"],
  macro: ["government-macro", "central-bank"],
  "earnings-event": ["official-earnings", "earnings-call-transcript", "company-ir"],
  "sector-breadth": ["financial-publication", "market-data"],
};

export type ResearchPlan = {
  planId: string;
  /** = `ResearchRequest.findingId`. */
  requestId: string;
  question: string;
  targetEntities: SignalEntity[];
  requiredEvidenceTypes: MissingEvidenceType[];
  sourceClasses: SourceClass[];
  /** Always `<= ResearchRequest.maximumSourceCount` — the Planner may only ever be more conservative than the Brain asked for, never less. */
  maximumSourceCount: number;
  costClass: CostBudgetClass;
  /** Always `<= ResearchRequest.expiresAt`. */
  expiresAt: string;
  stoppingCondition: StoppingCondition;
  /** Deterministic — same logical `ResearchRequest` content always produces the same fingerprint, the Cache's lookup key. */
  cacheFingerprint: string;
  createdAt: string;
};

// ---------------------------------------------------------------------------
// Cost Controller
// ---------------------------------------------------------------------------

export type CostGateDecision = { allowed: true } | { allowed: false; reason: string };

// ---------------------------------------------------------------------------
// Evidence (Phase 2A: fixture-shaped only — no real Normalizer/Collector yet)
// ---------------------------------------------------------------------------

/**
 * The Critical Data Integrity Rule this feature is built around (Phase 2B):
 * every piece of collected data carries exactly one of these. Only
 * `LIVE`/`CACHED_LIVE` may ever become evidentiary — contribute to
 * `ResearchResult.supportingEvidenceIds`, `independentSourceCount`,
 * verification, or confidence. `FALLBACK`/`MOCK`/`ILLUSTRATIVE` content is
 * still collected and normalized (useful for diagnostics), but
 * `isEvidentiaryProvenance()` below is the single, enforced gate everything
 * downstream must check before treating an item as real support. Defined
 * here (not in `sources/types.ts`) so both `EvidenceItem` in this file and
 * `RawEvidenceCandidate` in `sources/types.ts` share one source of truth
 * without a circular import between the two.
 *
 * Phase 2B's two connectors (market-data, news) only ever emit `LIVE`,
 * `FALLBACK`, `MOCK`, or `UNAVAILABLE` — `CACHED_LIVE` and `ILLUSTRATIVE`
 * exist for future connector classes and are never emitted by anything
 * implemented in this phase; both are treated identically to their nearest
 * sibling by `isEvidentiaryProvenance()` regardless.
 */
export type SourceProvenanceStatus =
  "LIVE" | "CACHED_LIVE" | "FALLBACK" | "MOCK" | "ILLUSTRATIVE" | "UNAVAILABLE";

/** The single, enforced evidentiary gate — every module that filters evidence for research purposes (Result Builder, Dedup, Verification) must go through this, never re-implement the LIVE/CACHED_LIVE check inline. */
export function isEvidentiaryProvenance(status: SourceProvenanceStatus): boolean {
  return status === "LIVE" || status === "CACHED_LIVE";
}

/**
 * The evidence contract every connector's real output is normalized into
 * (see the Architecture Review's fuller `EvidenceItem`, §8 Evidence
 * Normalization). Phase 2A only ever produced these via
 * `test-fixtures.ts`'s `buildEvidenceItem()`; Phase 2B's `normalizer.ts` is
 * the first real producer, from `RawEvidenceCandidate`s collected through
 * the Source Registry.
 */
export type EvidenceItem = {
  evidenceId: string;
  sourceId: string;
  sourceClass: SourceClass;
  sourceUrl: string | null;
  title: string;
  statement: string;
  publishedAt: string | null;
  retrievedAt: string;
  entityRefs: SignalEntity[];
  evidenceType: MissingEvidenceType | "other";
  directness: "direct" | "indirect";
  sourceTier: "primary" | "secondary";
  /** Phase 2B — see `SourceProvenanceStatus`'s own doc comment above. Copied straight from the `RawEvidenceCandidate` that produced this item; the Normalizer never re-derives or upgrades it. */
  provenanceStatus: SourceProvenanceStatus;
  /** Phase 2B — copied from the producing connector's own `SourceDescriptor.authorityTier` at normalization time. Used by the Dedup Engine's canonical-selection order; not a full Source Quality Engine (Phase 2C). */
  sourceAuthorityTier: 1 | 2 | 3;
  /** Phase 2B — a normalized-text hash of `statement`, used by the Dedup Engine for exact-match grouping. */
  contentFingerprint: string;
};

// ---------------------------------------------------------------------------
// Evidence Families (Deduplication Engine, Phase 2B)
// ---------------------------------------------------------------------------

export type EvidenceFamilyReason =
  "identical-fingerprint" | "near-duplicate-text" | "single-item-family";

/**
 * The Deduplication Engine's output — a group of evidence items judged to
 * be reporting the same underlying fact, plus which one is canonical. Ten
 * copies of one wire story become one `EvidenceFamily` with ten
 * `memberEvidenceIds`, not ten independent-looking items — this is the
 * structural guarantee behind `ResearchResult.independentSourceCount` never
 * being inflated by repeated reporting.
 */
export type EvidenceFamily = {
  familyId: string;
  canonicalEvidenceId: string;
  memberEvidenceIds: string[];
  reason: EvidenceFamilyReason;
  /** Which canonical-selection rule actually decided it (evidentiary-first, primary-over-secondary, authority tier, earlier publication, more complete provenance, or the final id tie-break) — human-readable, for diagnostics. */
  canonicalSelectionReason: string;
  /** True only when the canonical member is itself evidentiary — a family whose only members are non-evidentiary contributes 0 to `independentSourceCount`, never silently promoted just because it exists as a family. */
  contributesIndependentSource: boolean;
};

// ---------------------------------------------------------------------------
// Basic Verification (Phase 2B)
// ---------------------------------------------------------------------------

export type VerificationCheck =
  | "date-validity"
  | "not-future-dated"
  | "entity-match"
  | "source-reference-valid"
  | "real-provenance"
  | "market-consistency"
  | "freshness"
  | "not-superseded";

export type VerificationCheckResult = "pass" | "fail" | "unverifiable";

/**
 * Only the deterministic checks Phase 2B's actual infrastructure can
 * perform — see `verification.ts`'s own doc comment for exactly what each
 * check can and cannot establish. This never claims to verify whether the
 * underlying real-world statement is true, only whether the evidence itself
 * is internally consistent, dated sensibly, about the right entity, and
 * genuinely real (not mock/fallback).
 */
export type VerificationResult = {
  evidenceId: string;
  checks: Partial<Record<VerificationCheck, VerificationCheckResult>>;
  /** "failed" if any check explicitly failed; "verified" if at least one check passed and none failed; "unverified" if every check that ran was unverifiable (or none could run at all). */
  overallStatus: "verified" | "unverified" | "failed";
};

/**
 * The Phase 2A collection boundary — a plain injected async function, not
 * the full Source Registry/connector-interface design from the Architecture
 * Review (explicitly out of scope for 2A: "Do not implement connectors").
 * The Orchestrator has no default implementation of this — every caller
 * (today: only tests, via `buildFakeCollector()`) must supply one. A real
 * Phase 2B implementation of this exact same function shape will be backed
 * by real connectors through the future Source Registry; the Orchestrator
 * itself does not need to change shape when that happens.
 */
export type EvidenceCollector = (plan: ResearchPlan) => Promise<EvidenceItem[]>;

// ---------------------------------------------------------------------------
// Research Result
// ---------------------------------------------------------------------------

/**
 * `CONFLICTING_EVIDENCE` became reachable in Phase 2C.2 — the Contradiction
 * Engine now exists, and `buildResearchResult()` emits this status whenever
 * a real, unresolved contradiction exists between two pieces of otherwise-
 * supporting evidence (see `result-builder.ts`'s `resolveStatus()`).
 * `EXPIRED` is still a read-time status the Cache module already fully
 * handles by treating an expired entry as a miss (see `cache.ts`) rather
 * than ever returning a result flagged `EXPIRED` — not reachable from
 * anything implemented in any phase so far.
 */
export type ResearchResultStatus =
  "COMPLETED" | "PARTIAL" | "INSUFFICIENT_EVIDENCE" | "CONFLICTING_EVIDENCE" | "FAILED";

export type ResearchConfidenceTier = "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";

/**
 * Phase 2A's confidence computation is intentionally minimal — evidence
 * COUNT and TIER only. No source-quality vector, no verification, no
 * dedup-aware/corroboration weighting, no contradiction penalty — those
 * belong to Phase 2B/2C's Source Quality, Verification, Ranking, and (a
 * fuller) Confidence Engine. Every factor here is literally counted from a
 * real `EvidenceItem[]`, never estimated or self-reported by an AI model.
 */
export type ResearchConfidence = {
  tier: ResearchConfidenceTier;
  factors: {
    evidenceCount: number;
    primaryEvidenceCount: number;
    directEvidenceCount: number;
  };
};

export type ResearchResult = {
  researchId: string;
  /** = `ResearchRequest.findingId` — traces this result back to the Brain finding that triggered it. */
  requestId: string;
  question: string;
  status: ResearchResultStatus;
  /** Deterministic, template-built prose — never AI-authored. This is what makes the result usable without any AI Presenter. */
  evidenceSummary: string;
  supportingEvidenceIds: string[];
  /** `requiredEvidenceTypes` from the plan that no collected evidence item actually covered. */
  missingEvidenceTypes: MissingEvidenceType[];
  confidence: ResearchConfidence;
  sourceCount: number;
  /**
   * Phase 2B — the number of independent evidence FAMILIES supporting this
   * result, not the raw evidentiary item count. Ten copies of one wire
   * story contribute 1 here, not 10 — see `EvidenceFamily`'s own doc
   * comment. Equals `sourceCount` whenever no deduplication pass ran
   * (Phase 2A's fake-collector path, or any caller that doesn't supply
   * `families` to `buildResearchResult`), which is the correct identity
   * behavior: with nothing grouped, every item is trivially its own family.
   */
  independentSourceCount: number;
  /**
   * Phase 4B.1 — the real, already-normalized/verified `EvidenceItem[]`
   * this result actually treats as support (the same set `supportingEvidenceIds`
   * names, in the same order) — never a second collection or re-verification
   * pass, and never the raw non-evidentiary items excluded from support.
   * Always `[]` for `FAILED`/`INSUFFICIENT_EVIDENCE` (mirrors
   * `supportingEvidenceIds` being `[]` in both cases). Exists so a consumer
   * outside this module (the Reasoning Engine) can resolve an evidence id
   * to a real item without re-deriving it from `hypotheses`/`rankedEvidence`/
   * `contradictions` alone.
   */
  evidence: EvidenceItem[];
  /**
   * Phase 4B.1 — the real `EvidenceFamily[]` the Deduplication Engine
   * produced for this result's evidence (see `EvidenceFamily`'s own doc
   * comment) — never recomputed by a consumer. `[]` whenever `evidence` is
   * `[]` (nothing to group), and `[]` when the caller doesn't supply
   * `families` to `buildResearchResult` (Phase 2A's no-dedup identity
   * behavior, same default `independentSourceCount` already uses).
   */
  evidenceFamilies: EvidenceFamily[];
  /**
   * Phase 2C.2 — real, detected disagreements among the collected evidence.
   * Always present (never `undefined`), defaults to `[]` when the caller
   * doesn't supply a `contradictions` list to `buildResearchResult()` —
   * every existing Phase 2A/2B/2C.1 call site keeps compiling and behaving
   * identically. Preserves both sides always; never states which side is
   * "correct" (see `Contradiction`'s own doc comment).
   */
  contradictions: Contradiction[];
  /**
   * Phase 2C.2 — structured, evidence-backed explanations for what this
   * research turned up, reusing the Intelligence Brain's own `Hypothesis`
   * type verbatim (see `ResearchHypothesis`'s own doc comment). Defaults to
   * `[]` when not supplied. Never contains a causal claim without real
   * `supportingEvidenceIds`.
   */
  hypotheses: ResearchHypothesis[];
  /**
   * Phase 2C.2 — the Intelligence Brain's own `summarizeHypotheses()`
   * (`features/intelligence-engine/brain/hypothesis-layer.ts`), called
   * verbatim on `hypotheses` — never a second, re-implemented summarization
   * rule. Defaults to `{ kind: "insufficient-evidence" }` (that same
   * function's own honest answer for `[]`) when `hypotheses` is empty.
   */
  hypothesisSummary: HypothesisSetSummary;
  /**
   * Phase 2C.3 — the Evidence Ranking Engine's (`ranking.ts`) full ordering
   * of the evidence this research collected, reused (not recomputed) to
   * order `supportingEvidenceIds`/`evidenceSummary` below. Always present
   * (never `undefined`), defaults to `[]` when the caller doesn't supply a
   * `rankedEvidence` list to `buildResearchResult()` — every existing Phase
   * 2A/2B/2C.1/2C.2 call site keeps compiling and behaving identically
   * (supporting evidence stays in its original collection order).
   */
  rankedEvidence: RankedEvidenceItem[];
  /**
   * Phase 2C.3 — the Advanced Confidence Engine's (`confidence.ts`)
   * multi-factor score, computed alongside (never replacing) the
   * count-only `confidence` above for backward compatibility. `null` only
   * when the caller doesn't supply one to `buildResearchResult()` — every
   * existing Phase 2A/2B/2C.1/2C.2 call site keeps compiling and behaving
   * identically. When present, its own `score` can still legitimately be
   * `null` for an `INSUFFICIENT` tier — see `AdvancedResearchConfidence`'s
   * own doc comment.
   */
  advancedConfidence: AdvancedResearchConfidence | null;
  generatedAt: string;
  expiresAt: string;
  cacheFingerprint: string;
  costMetadata: {
    costClass: CostBudgetClass;
    sourcesCollected: number;
    durationMs: number;
  };
  failureMetadata: { reason: string } | null;
};

// ---------------------------------------------------------------------------
// Source Quality Engine (Phase 2C.1)
// ---------------------------------------------------------------------------

/**
 * A structured quality assessment, never a single trust score — a Tier 1
 * source can still be incomplete, a Tier 3 source can still contain useful
 * supporting evidence. `historicalReliability` is honestly `null` in every
 * assessment this phase produces: real reliability tracking requires
 * persisted outcomes over time (Phase 2D's `research_source_quality_cache`
 * proposal), which doesn't exist yet — this is never estimated or seeded
 * with an unverifiable external reputation score.
 */
export type SourceQualityDimensions = {
  primaryAuthority: number;
  directness: number;
  reputation: number;
  historicalReliability: number | null;
  recency: number;
  specificity: number;
  independence: number;
  transparency: number;
  corroboration: number;
  /** Higher = more concerning. No real conflict-of-interest signal exists yet — every assessment carries the same honest, documented "unknown, assumed low absent evidence" placeholder (see `quality.ts`), never a fabricated per-source judgment. */
  conflictOfInterest: number;
};

export type SourceQualityAssessment = {
  evidenceId: string;
  dimensions: SourceQualityDimensions;
  /** 0-100, a fixed weighted combination of `dimensions` — a display/ranking convenience, never the sole signal anything downstream should reason from instead of the full vector. */
  compositeScore: number;
  compositeTier: 1 | 2 | 3;
};

// ---------------------------------------------------------------------------
// Evidence Ranking Engine (Phase 2C.1)
// ---------------------------------------------------------------------------

export type RankedEvidenceFactors = {
  relevance: number;
  quality: number;
  directness: number;
  independence: number;
  corroboration: number;
  freshness: number;
};

/** Ranks evidence for ONE research question — never a global evidence leaderboard, and never confuses source popularity with evidence strength (no factor here is derived from outlet fame/traffic). */
export type RankedEvidenceItem = {
  evidenceId: string;
  /** 1-based; deterministic tie-break by `evidenceId` when scores are equal. */
  rank: number;
  score: number;
  factors: RankedEvidenceFactors;
};

// ---------------------------------------------------------------------------
// Advanced Confidence Engine (Phase 2C.1)
// ---------------------------------------------------------------------------

export type AdvancedConfidenceFactors = {
  evidenceCount: number;
  primaryEvidenceCount: number;
  independentSourceCount: number;
  averageQualityScore: number;
  verifiedCount: number;
  unverifiedCount: number;
  failedVerificationCount: number;
  missingRequiredEvidenceCount: number;
};

/**
 * A standalone, richer alternative to `ResearchConfidence` (Phase 2A/2B's
 * count-only tier) — deliberately a NEW type, not a modification of
 * `ResearchConfidence`/`ResearchResult`, so nothing in Phase 2B changes
 * shape or behavior. `score` is `null` only for `INSUFFICIENT` (there is
 * nothing real to score); every other tier always carries a real, factor-
 * derived number, never an LLM's self-reported confidence.
 */
export type AdvancedResearchConfidence = {
  tier: ResearchConfidenceTier;
  score: number | null;
  factors: AdvancedConfidenceFactors;
};

// ---------------------------------------------------------------------------
// Contradiction Engine (Phase 2C.2)
// ---------------------------------------------------------------------------

export type ContradictionKind =
  | "direct"
  | "scope-mismatch"
  | "timing-mismatch"
  | "fact-vs-interpretation"
  | "primary-vs-secondary"
  | "unresolved";

/**
 * A detected contradiction between exactly two real `EvidenceItem`s — never
 * resolves which side is "correct" (see `contradiction.ts`'s own doc
 * comment for the full deterministic detection rules). `evidenceIds` always
 * references two real, already-collected evidence ids; a contradiction is
 * never fabricated between items that don't both genuinely exist.
 */
export type Contradiction = {
  contradictionId: string;
  kind: ContradictionKind;
  evidenceIds: [string, string];
  /** States both sides in plain language — never picks a winner. */
  description: string;
};

// ---------------------------------------------------------------------------
// Hypothesis Builder (Phase 2C.2)
// ---------------------------------------------------------------------------

export type ResearchHypothesisCategory =
  | "company-specific-event"
  | "earnings-related-event"
  | "sector-movement"
  | "broad-market-movement"
  | "macro-event"
  | "technical-liquidity-movement"
  | "unexplained-movement";

/**
 * The Intelligence Brain's own `Hypothesis` type (`features/
 * intelligence-engine/brain/types.ts`), reused verbatim and extended
 * additively — never forked, never redefined. `category` and `provenance`
 * are the only fields Brain's `Hypothesis` doesn't already have; every
 * other field (`supportingEvidenceIds`, `conflictingEvidenceIds`,
 * `missingEvidenceTypes`, `confidence`, `status`) is exactly Brain's own
 * shape, which is also why a `ResearchHypothesis[]` can be passed directly
 * into Brain's own `summarizeHypotheses()` with no adapter — the Brain
 * module is never modified, only consumed.
 */
export type ResearchHypothesis = Hypothesis & {
  category: ResearchHypothesisCategory;
  provenance: {
    /** Which deterministic rule produced this hypothesis — e.g. `"category-grouping:earnings-related-event"` — for diagnostics, never an AI attribution. */
    ruleId: string;
    generatedAt: string;
  };
};
