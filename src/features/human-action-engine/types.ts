import type { CauseClassification } from "@/features/cause-attribution/types";
import type { DecisionGuidanceAction, SetupQualityAssessment } from "@/features/decision-guidance/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { ContradictionSeverityLevel, ThesisHealth } from "@/features/evidence-engine/health-types";
import type { EvidenceItem } from "@/features/evidence-engine/types";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import type { DecisionBasis } from "@/features/human-action-engine/decision-basis";

/**
 * Decision Guidance V2 — Human Action Engine. SHADOW MODE (Phase 47): a
 * pure, deterministic function nothing in production calls yet. Converts
 * market intelligence (Setup Quality, Action Confidence, Evidence V2.2
 * Thesis Health) + user context (`DecisionUserProfile`, position) into ONE
 * of 8 plain-language actions — never a second scoring pass over raw
 * evidence (Phase 6: "Human Action Engine consumes V2.2 output").
 *
 * CORE PRODUCT PRINCIPLE: MARKET QUALITY + THESIS HEALTH + USER PROFILE +
 * POSITION CONTEXT = HUMAN ACTION. A strong setup and a correct action for
 * THIS user are not the same thing — see `action-policy.ts`'s own doc
 * comment for exactly how each input constrains the output.
 *
 * Existing technical guidance (`DecisionGuidanceAction`:
 * MONITOR/INVESTIGATE/WAIT_FOR_CONFIRMATION/REVIEW_POSITION/REVIEW_RISK/
 * NO_ACTION) is UNTOUCHED and remains the internal signal
 * `decision-guidance/decision.ts` already produces — this engine sits
 * above it, consumes it as one input (`technical-compat.ts`), and never
 * replaces or deletes it (Phase 46).
 */

export const HUMAN_ACTIONS = [
  "CONSIDER_BUYING",
  "WAIT",
  "HOLD",
  "CONSIDER_ADDING",
  "CONSIDER_REDUCING",
  "CONSIDER_SELLING",
  "STAY_AWAY",
  "NO_ACTION_NEEDED",
] as const;
export type HumanAction = (typeof HUMAN_ACTIONS)[number];

/** Never surfaced in normal UI (Phase 33/58) — a presentation layer maps this to plain copy ("Consider buying," never "CONSIDER_BUYING" or "BUY NOW"). */
export const HUMAN_ACTION_LABEL: Record<HumanAction, string> = {
  CONSIDER_BUYING: "Consider buying",
  WAIT: "Wait",
  HOLD: "Hold",
  CONSIDER_ADDING: "Consider adding",
  CONSIDER_REDUCING: "Consider reducing",
  CONSIDER_SELLING: "Consider selling",
  STAY_AWAY: "Stay away",
  NO_ACTION_NEEDED: "No action needed",
};

/** Ownership-allowed action sets (Phase 4) — structural, never a runtime check the caller could bypass; `action-policy.ts`'s two resolvers each only ever return a value from their own set. */
export const UNOWNED_ACTIONS: ReadonlySet<HumanAction> = new Set([
  "CONSIDER_BUYING",
  "WAIT",
  "STAY_AWAY",
  "NO_ACTION_NEEDED",
]);
export const OWNED_ACTIONS: ReadonlySet<HumanAction> = new Set([
  "HOLD",
  "CONSIDER_ADDING",
  "CONSIDER_REDUCING",
  "CONSIDER_SELLING",
  "NO_ACTION_NEEDED",
]);

export type HumanActionConfidenceBand = "LOW" | "MODERATE" | "HIGH";

export type HumanActionUrgency = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

/**
 * Deterministic reason-category vocabulary (Phase 45) — normal UI renders
 * `reason`/`supportingReasons`/`cautionReasons` plain-language strings
 * directly; these categories exist for filtering/analytics/observability,
 * never shown raw to a normal user.
 */
export type ActionReasonCategory =
  | "THESIS_STRONG"
  | "THESIS_DETERIORATING"
  | "CRITICAL_CONTRADICTION"
  | "LOW_EVIDENCE_COVERAGE"
  | "HIGH_AGREEMENT"
  | "RISK_MISMATCH"
  | "CONCENTRATION_HIGH"
  | "PROFIT_PROTECTION"
  | "LOSS_TOLERANCE"
  | "PROFILE_INCOMPLETE"
  | "COST_BASIS_UNKNOWN"
  | "CAPITAL_CONSTRAINT"
  | "WAITING_FOR_CONFIRMATION"
  | "ASSET_EXCLUDED"
  | "STABLE_NO_CHANGE";

export type ActionReason = { category: ActionReasonCategory; text: string };

/** Phase 8 — position inputs for an owned asset. `costBasisEstimated: true` means `averageCost` is a neutral placeholder (Personal Investment Profile V2's own flag) — `unrealizedPLPercent`/`unrealizedPLAbsolute` are `null` whenever cost basis is unknown OR estimated (Phase 35: never fabricate P/L-aware advice). */
export type PositionContext = {
  quantity: number;
  averageCost: number | null;
  costBasisEstimated: boolean;
  currentPrice: number;
  positionValue: number;
  /** Real share of portfolio balance, 0-100 — mirrors `PersonalRelevanceAssessment.portfolioWeightPercent`. */
  portfolioWeightPercent: number;
  unrealizedPLPercent: number | null;
  unrealizedPLAbsolute: number | null;
  /** `null` when the holding's first-added date isn't available to the caller. */
  holdingAgeDays: number | null;
};

/** Read-only mirrors of already-computed V2.2/V1 fields — this engine recomputes none of them (Phase 6). */
export type HumanActionThesisContext = {
  health: ThesisHealth;
  thesisLifecycleState: ThesisState | null;
  causeClassification: CauseClassification | null;
  setupQuality: SetupQualityAssessment;
  technicalActionConfidenceBand: "LOW" | "MODERATE" | "HIGH";
  /**
   * Part 5 §5/§9 — the SAME `NEWS_CATALYST` evidence items `health` was
   * already computed from (`collectEvidence()`'s bundle, filtered), exposed
   * so a presentation layer can classify a specific news item's thesis
   * relation (`evidence-engine/news-thesis-relation.ts`) without a second,
   * independent evidence computation. Optional and defaults to `[]` —
   * no existing caller/test needs to change.
   */
  newsEvidence?: EvidenceItem[];
};

export type HumanActionPersonalContext = {
  personalRelevance: PersonalRelevanceAssessment | null;
  decisionProfile: DecisionUserProfile | null;
  /** `null` = unknown (never treated as "has capital"); `false` = explicitly known to have none (Phase 23). */
  hasDeployableCapital: boolean | null;
  /**
   * Cash / Deployable Capital V1 — the richer context behind
   * `hasDeployableCapital` above (status/freshness/source), used for
   * caution copy and confidence adjustments on `CONSIDER_BUYING`/
   * `CONSIDER_ADDING` (Phase 9/19). Optional so every pre-existing test
   * fixture/production call site that only ever set `hasDeployableCapital`
   * keeps compiling unchanged — `null`/`undefined` degrade to the same
   * "no extra context available" behavior as before this phase.
   */
  deployableCapitalContext?: DeployableCapitalContext | null;
  /** `true` when `assetSymbol`'s class is in `decisionProfile.assetPreferences.excluded` (Phase 24). */
  assetExcluded: boolean;
};

/** Phase 51 — the small, serializable projection a future Position Protection phase can diff against a prior evaluation. Never a giant duplicate of `HumanActionDecision`'s full evidence/thesis/personal context. */
export type HumanActionDecisionSnapshot = {
  assetSymbol: string;
  action: HumanAction;
  confidence: HumanActionConfidenceBand;
  urgency: HumanActionUrgency;
  thesisHealthScore: number;
  thesisHealthState: ThesisHealth["state"];
  observedAt: string;
  version: number;
};

export type HumanActionInput = {
  assetSymbol: string;
  now: string;
  isHeld: boolean;
  thesisContext: HumanActionThesisContext;
  personalContext: HumanActionPersonalContext;
  /** Required when `isHeld` — a caller passing `isHeld: true` with `position: null` (position data unavailable) gets a safe, conservative `HOLD` fallback rather than a crash or a fabricated position read. */
  position: PositionContext | null;
  technicalGuidance: DecisionGuidanceAction;
  previous: HumanActionDecisionSnapshot | null;
};

export type HumanActionDecision = {
  assetSymbol: string;
  action: HumanAction;
  /** Plain-language label — `HUMAN_ACTION_LABEL[action]`, carried on the object so a UI never needs the lookup table itself. */
  actionLabel: string;
  confidence: HumanActionConfidenceBand;
  /** The real underlying 0-100 score `confidence` was banded from (Action-First UX V1 addendum) — never a fabricated per-band constant. */
  confidenceScore: number;
  urgency: HumanActionUrgency;

  /** The single primary, plain-language reason — never a raw enum, never LLM-generated (Phase 28/58). */
  reason: string;
  supportingReasons: ActionReason[];
  cautionReasons: ActionReason[];
  /** Production Semantic + Risk-Fit Cleanup V1 Phase 2 — deterministic provenance: is this action mainly about market evidence, personal risk fit, this position, concentration, capital, or a mix? Derived purely from `reason`/`supportingReasons`' own categories (`decision-basis.ts`) — never a new policy input. */
  decisionBasis: DecisionBasis;
  /** What Wavjor is watching for next, plain language (Phase 29). */
  watchNext: string[];
  /** What would change this decision, plain language (Phase 29). */
  whatWouldChangeDecision: string[];

  positionContext: PositionContext | null;
  evidenceContext: {
    agreementBand: ThesisHealth["agreement"]["band"];
    coverageFamilyCount: number;
    contradictionSeverity: ContradictionSeverityLevel;
  };
  thesisContext: HumanActionThesisContext;
  personalContext: HumanActionPersonalContext;

  /** True when a critical-contradiction/invalidation override bypassed normal stability/profile-readiness gating (Phase 32). */
  criticalOverrideApplied: boolean;
  /** True when this decision was held at the previous action by hysteresis rather than the raw policy output (Phase 30). */
  stabilityHeld: boolean;

  /** The existing internal technical guidance this evaluation also computed — preserved verbatim, never replaced (Phase 46). */
  technicalGuidance: DecisionGuidanceAction;
  /** True when `technicalGuidance` and `action` point in meaningfully different directions (Phase 48/49). */
  technicalConflict: boolean;

  generatedAt: string;
  version: number;
};
