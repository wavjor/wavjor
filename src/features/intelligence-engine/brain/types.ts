import type {
  IntelligenceStory,
  PriorityBand,
  SignalEntity,
  SignalEvidence,
} from "@/features/intelligence-engine/types";

/**
 * Wavjor Intelligence Brain — Phase 1 + Phase 1.5 contracts, exactly as
 * accepted in the two architecture reviews. Every type here is a request,
 * classification, or traceability structure — never a fact. AI never
 * produces any of these; it only ever receives an `AiReadyFinding` and
 * returns prose (`AiExplanation`, unchanged, in `features/ai-analysis/types.ts`).
 */

// ---------------------------------------------------------------------------
// Relationship Engine
// ---------------------------------------------------------------------------

export type CompoundFindingRelationshipKind =
  "same-category" | "compounding-portfolio-risk" | "shared-entity";

/** A synthesized, still-deterministic finding spanning >=2 signals that story-engine.ts's single-key grouping cannot see (different groupKeys — e.g. a "category" entity and a "holding" entity about the same real exposure). */
export type CompoundFinding = {
  id: string;
  kind: "compound";
  signalIds: string[];
  /** Which existing `IntelligenceStory` ids this compound finding overlaps with — filled in by `brain.ts` once both stories and compound findings exist, not by the relationship rule itself. */
  storyIds: string[];
  relationshipKind: CompoundFindingRelationshipKind;
  headline: string;
  summary: string;
  /** 0-100 — derived from constituent signal strength, never re-invented. */
  strength: number;
  /** 0-100 — min() of constituent signal confidence. A compound claim is never more certain than its weakest link. */
  confidence: number;
  entity: SignalEntity;
  evidence: SignalEvidence[];
  priority: number;
  priorityBand: PriorityBand;
};

// ---------------------------------------------------------------------------
// Conflict Engine
// ---------------------------------------------------------------------------

export type ConflictKind = "performance-vs-risk" | "market-vs-personal" | "signal-disagreement";

/** A detected contradiction. Represents both sides — never decides which is "correct". */
export type ConflictFinding = {
  id: string;
  kind: "conflict";
  signalIds: [string, string];
  conflictKind: ConflictKind;
  /** 0-100 — min(priority of both sides); a conflict is only as significant as its weaker side. */
  severity: number;
  headline: string;
  summary: string;
  entity: SignalEntity;
  evidence: SignalEvidence[];
  priority: number;
  priorityBand: PriorityBand;
  confidence: number;
};

export type BrainFinding = CompoundFinding | ConflictFinding;

// ---------------------------------------------------------------------------
// Evidence Graph
// ---------------------------------------------------------------------------

export type EvidenceNodeKind = "signal" | "evidence-item" | "story" | "finding";
export type EvidenceNode = { id: string; kind: EvidenceNodeKind; label: string };
export type EvidenceEdgeRelation =
  "supports" | "reinforces" | "conflictsWith" | "derivedFrom" | "absorbedInto";
export type EvidenceEdge = { from: string; to: string; relation: EvidenceEdgeRelation };
/** Request-scoped, read-only after construction. Never persisted, never contains an invented fact. */
export type EvidenceGraph = { nodes: EvidenceNode[]; edges: EvidenceEdge[] };

// ---------------------------------------------------------------------------
// Importance Engine
// ---------------------------------------------------------------------------

export type RankedFindingKind = "story" | "compound" | "conflict";

/** A second-pass ranking wrapper — never recomputes or overwrites the wrapped finding's own V1 priority/scoring. */
export type RankedFinding = {
  id: string;
  kind: RankedFindingKind;
  finding: IntelligenceStory | BrainFinding;
  /** 0-100 — the Brain's own cross-finding ranking score, distinct from `finding.priority`. */
  importance: number;
  /** true once this finding's constituent signals are fully absorbed into a higher-importance compound/conflict finding — still present in the array (never deleted), just not meant for primary display. */
  suppressed: boolean;
};

// ---------------------------------------------------------------------------
// AI Context Builder
// ---------------------------------------------------------------------------

/** The minimal, bounded shape ever handed to an `AiProvider` for a single finding — never the full Evidence Graph, never unrelated signals. */
export type AiReadyFinding = {
  headline: string;
  summary: string;
  evidence: SignalEvidence[];
  confidence: number;
  priorityBand: PriorityBand;
  kind: RankedFindingKind;
};

// ---------------------------------------------------------------------------
// Reasoning Hook
// ---------------------------------------------------------------------------

export type ReasoningDepth = "NONE" | "LIGHT" | "STANDARD" | "DEEP";
export type CostBudgetClass = "ZERO" | "LOW" | "STANDARD" | "HIGH";

/** A structured request for a future Reasoning Engine — this hook never reasons itself, never calls AI. */
export type ReasoningRequest = {
  findingId: string;
  reasoningRequired: boolean;
  reasoningDepth: ReasoningDepth;
  reason: string;
  evidenceIds: string[];
  unresolvedQuestions: string[];
  confidenceFloor: number;
  tokenBudgetClass: CostBudgetClass;
};

// ---------------------------------------------------------------------------
// Research Hook
// ---------------------------------------------------------------------------

export type ResearchPriority = "NONE" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type MissingEvidenceType = "news" | "macro" | "earnings-event" | "sector-breadth";

/** A structured request for a future Research Engine — this hook never browses, searches, or calls AI. */
export type ResearchRequest = {
  findingId: string;
  researchRequired: boolean;
  researchPriority: ResearchPriority;
  researchQuestion: string;
  knownEvidenceIds: string[];
  missingEvidenceTypes: MissingEvidenceType[];
  targetEntities: SignalEntity[];
  sourceQualityMinimum: "LOW" | "MEDIUM" | "HIGH";
  maximumSourceCount: number;
  maximumCostClass: CostBudgetClass;
  stoppingCondition: string;
  expiresAt: string;
};

// ---------------------------------------------------------------------------
// Decision Engine
// ---------------------------------------------------------------------------

export type DecisionAction =
  | "SUPPRESS"
  | "STORE_AS_CONTEXT"
  | "SHOW_ON_DASHBOARD"
  | "REQUEST_REASONING"
  | "REQUEST_RESEARCH"
  | "ADD_TO_WATCHING"
  | "CREATE_ALERT_CANDIDATE"
  | "NOTIFY_USER"
  | "REQUEST_NEXT_CONSIDERATION"
  | "ARCHIVE_AS_RESOLVED";

export type InterruptionLevel = "SILENT" | "PASSIVE" | "VISIBLE" | "PROACTIVE" | "URGENT";
export type RequiredCapability = "reasoning" | "research" | "alerts" | "notifications";

/** Product-behavior decision. `CREATE_ALERT_CANDIDATE` is a suggestion only — the existing Alert Trigger Engine (`features/alerts/trigger-engine.ts`) remains the sole writer of `alert_rules`/`notifications`. */
export type Decision = {
  findingId: string;
  action: DecisionAction;
  reason: string;
  urgency: number;
  userInterruptionLevel: InterruptionLevel;
  requiredCapabilities: RequiredCapability[];
  expiry: string | null;
  evidenceIds: string[];
};

// ---------------------------------------------------------------------------
// User Model
// ---------------------------------------------------------------------------

export type StatedPreference = {
  value: string | number | boolean;
  source: "explicit";
  setAt: string;
};
export type InferredPreference = {
  value: string | number | boolean;
  source: "inferred";
  confidence: number;
  observedAt: string;
};

/** Optional, read-only input — Phase 1 has no persistence/inference generator behind this type. Consumption only. */
export type UserModel = {
  investmentHorizon: "short" | "medium" | "long" | null;
  riskSensitivity: number | null;
  preferredTopics: string[];
  ignoredTopics: string[];
  notificationSensitivity: number | null;
  researchDepthPreference: ReasoningDepth | null;
  shortTermMovementImportance: number | null;
  concentrationImportance: number | null;
  statedPreferences: Record<string, StatedPreference>;
  inferredPreferences: Record<string, InferredPreference>;
  preferenceConfidence: number;
  lastUpdatedAt: string;
};

/** A view-only re-weighting — never mutates the `RankedFinding`/`IntelligenceSignal` it's computed from. */
export type RelevanceAdjustment = {
  findingId: string;
  baseImportance: number;
  relevanceMultiplier: number;
  interruptionNudge: -1 | 0 | 1;
  appliedPreferences: string[];
};

// ---------------------------------------------------------------------------
// Hypothesis Layer
// ---------------------------------------------------------------------------

export type HypothesisStatus =
  "PROPOSED" | "SUPPORTED" | "COMPETING" | "WEAKENED" | "REJECTED" | "UNRESOLVED";

/** Phase 1 never creates one of these — the array this type populates is always empty today. The hook exists so a future Reasoning/Research Engine has somewhere stable to attach output. */
export type Hypothesis = {
  hypothesisId: string;
  findingId: string;
  statement: string;
  supportingEvidenceIds: string[];
  conflictingEvidenceIds: string[];
  missingEvidenceTypes: MissingEvidenceType[];
  confidence: number;
  status: HypothesisStatus;
  requiresResearch: boolean;
};

export type HypothesisSetSummary =
  | { kind: "strongly-supported"; hypothesisId: string }
  | { kind: "competing"; hypothesisIds: string[] }
  | { kind: "conflicting"; hypothesisIds: string[] }
  | { kind: "insufficient-evidence" };

// ---------------------------------------------------------------------------
// Next Consideration Pipeline
// ---------------------------------------------------------------------------

export type NextConsiderationCategory =
  | "MONITOR"
  | "INVESTIGATE"
  | "REVIEW_EXPOSURE"
  | "REVIEW_RISK"
  | "COMPARE_SCENARIOS"
  | "WAIT_FOR_EVIDENCE"
  | "NO_ACTION_NEEDED";

/** Never a trading recommendation — `forbiddenActions` is a structural field, always present, not a comment. */
export type NextConsiderationCandidate = {
  id: string;
  sourceFindingIds: string[];
  category: NextConsiderationCategory;
  headline: string;
  rationale: string;
  personalRelevance: number;
  urgency: number;
  confidence: number;
  evidenceIds: string[];
  forbiddenActions: ["BUY", "SELL", "STRONG_BUY", "STRONG_SELL"];
  expiresAt: string;
};

// ---------------------------------------------------------------------------
// Brain Output
// ---------------------------------------------------------------------------

/** The Brain's single, additive extension to `WavjorIntelligenceContext`. Valid (never throws, never null) even when every input is empty. */
export type BrainOutput = {
  compoundFindings: CompoundFinding[];
  conflictFindings: ConflictFinding[];
  ranked: RankedFinding[];
  evidenceGraph: EvidenceGraph;
  reasoningRequests: ReasoningRequest[];
  researchRequests: ResearchRequest[];
  decisions: Decision[];
  hypothesesByFinding: Record<string, HypothesisSetSummary>;
  nextConsideration: NextConsiderationCandidate | null;
  relevanceAdjustments: RelevanceAdjustment[];
};
