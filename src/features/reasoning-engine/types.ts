import type {
  Contradiction,
  EvidenceFamily,
  ResearchHypothesisCategory,
} from "@/features/research-engine/types";
import type { MissingEvidenceType } from "@/features/intelligence-engine/brain/types";

/**
 * Phase 4A.1 — contracts for the pure, deterministic comparison layer only.
 * Nothing here is a copy of `ResearchResult`/`ResearchHypothesis` state —
 * every type describes a NEW judgment ABOUT that already-computed data (a
 * causal-language tier, a reasoning-level status, a time-horizon
 * assessment), never a field this module is allowed to write back onto a
 * `ResearchHypothesis`/`Contradiction`/`EvidenceFamily`. No orchestrator,
 * request resolver, cache, cost controller, service/actions, Dashboard, Ask
 * Wavjor, AI presenter, or persistence type exists in this module — those
 * are later Phase 4 sub-phases (see the Phase 4 Architecture Review).
 */

/**
 * Closed vocabulary for how strongly a hypothesis's evidence may be
 * described as explaining an outcome — never free text a template could
 * accidentally overstate. Ordered strongest to weakest for capping/
 * downgrade comparisons (`causal-boundaries.ts`).
 */
export type CausalLanguageTier =
  | "CAUSED_BY"
  | "LIKELY_CONTRIBUTED_TO"
  | "CONSISTENT_WITH"
  | "MAY_BE_RELATED_TO"
  | "INSUFFICIENT_EVIDENCE";

/**
 * Reasoning-level status — a DISTINCT, wider vocabulary than Research's own
 * `HypothesisStatus` (`PROPOSED|SUPPORTED|COMPETING|WEAKENED|REJECTED|UNRESOLVED`,
 * `intelligence-engine/brain/types.ts`). Never reused as the same enum:
 * this layer folds in evidence coverage, contradiction severity, and
 * cross-hypothesis comparison that Research's own per-category
 * `resolveHypothesisStatus()` never sees.
 */
export type ReasoningHypothesisStatus =
  "SUPPORTED" | "PLAUSIBLE" | "COMPETING" | "WEAK" | "REJECTED" | "UNRESOLVED";

export type TimeHorizonBucket = "IMMEDIATE" | "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM";

/** How recent a hypothesis's best supporting evidence is — never derived from category alone (see `time-horizon.ts`'s `computeFreshness`). */
export type Freshness = "CURRENT" | "AGING" | "STALE";

/**
 * A hypothesis-level rollup of every `Contradiction` touching its own
 * evidence — `NONE` when untouched, otherwise the worst (highest-rank)
 * severity among all contradictions that reference it. Never averaged down.
 */
export type ContradictionSeverity = "NONE" | "MINOR" | "MATERIAL" | "SEVERE";

/**
 * One real `Contradiction` (`research-engine/types.ts`, verbatim, never
 * re-detected or re-scored) plus this layer's own severity classification
 * and which hypotheses it actually touches. Still preserves both real
 * `evidenceIds` and the original `description` — never resolves a winner.
 */
export type InterpretedContradiction = Contradiction & {
  severity: Exclude<ContradictionSeverity, "NONE">;
  involvedHypothesisIds: string[];
};

/**
 * Evidence-centric bookkeeping — which hypotheses one real evidence item
 * supports/conflicts with, its family membership (the mechanism behind
 * "duplicate-family reports count once"), and its existing rank/quality
 * (`RankedEvidenceItem`, never recomputed here). One entry per evidence id
 * referenced by at least one hypothesis.
 */
export type EvidenceMapping = {
  evidenceId: string;
  familyId: string | null;
  supportsHypotheses: string[];
  conflictsWithHypotheses: string[];
  rank: number | null;
  qualityScore: number | null;
};

/** The result of `causal-boundaries.ts`'s rule table — the tier plus which named rules actually fired, for traceability/testing. */
export type CausalAssessment = {
  tier: CausalLanguageTier;
  reasons: string[];
};

/** The result of `time-horizon.ts`'s per-hypothesis assessment. */
export type TimeHorizonAssessment = {
  horizon: TimeHorizonBucket;
  /** True when supporting evidence spans more than one horizon bucket — the hypothesis must not be treated as one clean time-scale claim. */
  mismatch: boolean;
  freshness: Freshness;
};

/**
 * The Hypothesis Comparison Engine's own output — WRAPS one
 * `ResearchHypothesis`, never modifies it. `researchConfidence` is a
 * clearly-labeled read-only mirror of `ResearchHypothesis.confidence`;
 * every other numeric/enum field here is a NEW judgment this layer computed,
 * never a value written back onto the Research-layer object.
 */
export type ReasoningHypothesis = {
  hypothesisId: string;
  category: ResearchHypothesisCategory;
  statement: string;
  supportingEvidenceIds: string[];
  conflictingEvidenceIds: string[];
  missingEvidenceTypes: MissingEvidenceType[];

  /** 0-100, family-deduplicated coverage — see `evidence-mapping.ts`. */
  evidenceCoverage: number;
  contradictionSeverity: ContradictionSeverity;

  timeHorizon: TimeHorizonBucket;
  timeHorizonMismatch: boolean;
  freshness: Freshness;

  causalLanguageTier: CausalLanguageTier;
  /** Which named causal-boundary rules actually fired for this hypothesis — empty when no cap/downgrade applied. */
  causalReasons: string[];

  /** Read-only mirror of `ResearchHypothesis.confidence` — never reassigned, never blended into a new number that could be mistaken for Research's own. */
  researchConfidence: number;
  status: ReasoningHypothesisStatus;
};

/** Re-exported for callers that only need family membership, not the full Reasoning contracts — avoids a second import path for the same research-engine type. */
export type { EvidenceFamily };

// ---------------------------------------------------------------------------
// Phase 4A.2 — Result construction contracts
// ---------------------------------------------------------------------------

/**
 * The Context Builder's resolved, EFFECTIVE mode — distinct from
 * `ReasoningRequest.reasoningDepth` (the Brain's own pre-evidence request).
 * `NO_REASONING_NEEDED` mirrors `reasoningDepth: "NONE"` directly.
 * `INSUFFICIENT_CONTEXT` is a runtime discovery (no usable `ResearchResult`
 * and no usable memory), never a value the Brain requests. Resolution may
 * only ever downgrade a requested LIGHT/STANDARD/DEEP, never upgrade one —
 * see `context-builder.ts`'s `resolveMode`.
 */
export type ReasoningMode =
  "NO_REASONING_NEEDED" | "LIGHT" | "STANDARD" | "DEEP" | "INSUFFICIENT_CONTEXT";

/**
 * The self-contained, leaf-layer "Brain finding" shape this feature
 * consumes — deliberately not importing `RankedFinding`/`IntelligenceStory`
 * from `intelligence-engine/`, same "stay a leaf layer" discipline as
 * `ai-analysis/types.ts`'s `IntelligenceStoryExplainInput`/
 * `BrainFindingExplainInput`. `personalImpact` and `direction` are both
 * already-computed, real fields a caller copies verbatim from the
 * originating `IntelligenceSignal`/`IntelligenceStory` — never recomputed
 * or estimated here.
 */
export type ReasoningFindingSummary = {
  findingId: string;
  headline: string;
  summary: string;
  /** The finding's own confidence, 0-100 — read-only context, never blended into `ReasoningConfidence`. */
  confidence: number;
  priorityBand: "HIGH" | "MEDIUM" | "LOW";
  /** 0-100, mirrors `IntelligenceSignal.personalImpact` verbatim — the sole input to `materiality.ts`'s `computeMateriality`. */
  personalImpact: number;
  /** Mirrors `IntelligenceStory.direction` verbatim — used only by `scenario-builder.ts` to decide which of UPSIDE/DOWNSIDE is even meaningful to construct, never to infer a hypothesis's own causal claim. */
  direction: "positive" | "negative" | "neutral";
};

/**
 * One partitioned conclusion — traceable back to a real `ReasoningHypothesis`
 * by id, never a restatement that drops the evidence/contradiction trail.
 * Deliberately minimal (no `evidenceCoverage`/`researchConfidence` here —
 * callers needing those look up the full `ReasoningHypothesis` by
 * `hypothesisId`); this is the Result-facing summary shape only.
 */
export type ReasoningConclusion = {
  hypothesisId: string;
  category: ResearchHypothesisCategory;
  statement: string;
  causalLanguageTier: CausalLanguageTier;
  status: ReasoningHypothesisStatus;
  evidenceIds: string[];
  contradictionIds: string[];
};

export type ScenarioKind = "BASE" | "UPSIDE" | "DOWNSIDE" | "UNRESOLVED";

/**
 * Never a price prediction — every field is a condition/impact/horizon
 * statement, never a number implying market direction. `confidence` is
 * always `<=` the underlying `ReasoningHypothesis.researchConfidence` it was
 * built from (see `scenario-builder.ts`).
 */
export type ReasoningScenario = {
  scenarioId: string;
  kind: ScenarioKind;
  conditions: string[];
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  userImpact: "LOW" | "MODERATE" | "HIGH";
  timeHorizon: TimeHorizonBucket;
  confidence: number;
  invalidationConditions: string[];
};

/**
 * The Memory Adapter's bounded, deterministic output — never a raw
 * `MemoryRecord`, never a `subjectKey` or any other internal id. Every flag
 * is display/context-only; none of them may be read by `confidence.ts` as a
 * numeric contribution (see that module's own doc comment for the
 * structural "no boost" guarantee).
 */
export type ReasoningMemorySummary = {
  /** <= 5, verbatim `CompressedMemoryContext.facts[].text` — never truncated mid-sentence, never re-worded. */
  facts: string[];
  recurrenceNoted: boolean;
  priorResearchNoted: boolean;
  priorDismissalNoted: boolean;
};

export type ReasoningConfidenceTier = "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";

export type ReasoningConfidenceFactors = {
  /** `null` only when there is no primary conclusion to mirror. */
  primaryConclusionResearchConfidence: number | null;
  evidenceCoverage: number;
  /** 0-40. */
  contradictionPenalty: number;
  /** 0-30. */
  competingHypothesisPenalty: number;
  /** Display-only — NEVER a numeric term in `score`'s formula. */
  memoryCorroboration: "NONE" | "PRESENT";
};

/**
 * Reasoning's OWN confidence — a distinct, parallel scale from
 * `ResearchConfidence`/`AdvancedResearchConfidence`, never blended into one
 * opaque number with either. `score: null` if and only if `tier ===
 * "INSUFFICIENT"` — every other tier always carries a real, factor-derived
 * number, never an LLM's self-report (there is no AI in this module at
 * all).
 */
export type ReasoningConfidence = {
  tier: ReasoningConfidenceTier;
  score: number | null;
  factors: ReasoningConfidenceFactors;
};

export type UncertaintyLevel = "LOW" | "MODERATE" | "HIGH" | "SEVERE";

/** `reasons` is non-empty whenever `level !== "LOW"` — uncertainty is never hidden behind an empty explanation. */
export type ReasoningUncertainty = {
  level: UncertaintyLevel;
  reasons: string[];
  missingEvidence: MissingEvidenceType[];
};

export type ReasoningResultStatus =
  | "COMPLETED"
  | "PARTIAL"
  | "INSUFFICIENT_EVIDENCE"
  | "CONFLICTING_EVIDENCE"
  | "NO_REASONING_NEEDED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

/**
 * The Reasoning Engine's one stable output contract (Phase 4 Architecture
 * Review §17). Every conclusion/scenario/evidence-id field is traceable back
 * to real `ResearchHypothesis`/`Contradiction`/`EvidenceItem` data — nothing
 * here is fabricated, and nothing here is a field this module ever writes
 * back onto `ResearchResult`/`ResearchHypothesis`/a `MemoryRecord`.
 */
export type ReasoningResult = {
  reasoningId: string;
  requestId: string;
  findingId: string;
  mode: ReasoningMode;
  status: ReasoningResultStatus;

  primaryConclusion: ReasoningConclusion | null;
  alternativeConclusions: ReasoningConclusion[];
  rejectedConclusions: ReasoningConclusion[];
  unresolvedQuestions: string[];

  scenarios: ReasoningScenario[];

  evidenceCoverage: number;
  supportingEvidenceIds: string[];
  conflictingEvidenceIds: string[];

  memorySummary: ReasoningMemorySummary;

  materiality: number;
  timeHorizon: TimeHorizonBucket;
  confidence: ReasoningConfidence;
  uncertainty: ReasoningUncertainty;

  missingEvidence: MissingEvidenceType[];
  nextConsideration: { headline: string; rationale: string } | null;
  researchNeeded: { reason: string; missingEvidenceTypes: MissingEvidenceType[] } | null;

  generatedAt: string;
  expiresAt: string;
  cacheFingerprint: string;
  deterministicVersion: string;
  failureMetadata: { reason: string } | null;
};

// ---------------------------------------------------------------------------
// Phase 4D.2 — User feedback on a persisted ReasoningResult
// ---------------------------------------------------------------------------

/** A closed, unscored vocabulary — data only. Never read by `result-builder.ts`/`orchestrator.ts`, never blended into `ReasoningConfidence`, never used to rank/suppress a finding. */
export type ReasoningFeedbackType = "HELPFUL" | "NOT_HELPFUL" | "UNCLEAR";

/**
 * A user's own reaction to one persisted `ReasoningResult`
 * (`reasoning_results.id`, Phase 4D.1) — never a field on `ReasoningResult`
 * itself, and never written back onto it. One row per (userId,
 * reasoningResultId): a changed mind updates this same record rather than
 * accumulating history.
 */
export type ReasoningFeedback = {
  id: string;
  userId: string;
  reasoningResultId: string;
  feedbackType: ReasoningFeedbackType;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};
