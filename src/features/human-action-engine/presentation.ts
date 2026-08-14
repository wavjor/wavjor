import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { HumanAction, HumanActionConfidenceBand, HumanActionDecision, HumanActionUrgency } from "@/features/human-action-engine/types";

/**
 * Action-First UX V1 Phase 2 — the ONE deterministic presentation truth for
 * `HumanActionDecision`. Every surface (Dashboard Radar, Opportunities,
 * Featured Opportunity, the Intelligence Drawer) renders THIS object, never
 * a bespoke per-component copy/formatting pass over the raw decision
 * (Phase 2: "Do not build separate copy logic in Dashboard and
 * Opportunities"). No LLM, no I/O — a pure mapping.
 *
 * `tone` is a controlled, small vocabulary (Phase 34) — never a raw color
 * choice made per-component. Components map `tone` to their own design
 * tokens; this module never emits a CSS class or hex value itself.
 */

export type HumanActionTone = "positive" | "neutral" | "caution" | "negative";

/** Exported (Dashboard Intelligence Consolidation V2) so the Dashboard "Today" composer can derive tone directly from a persisted `DecisionSnapshot.action` without recomputing a full `HumanActionDecision` — same single source of truth, never a second copy of this table. */
export const TONE_BY_ACTION: Record<HumanAction, HumanActionTone> = {
  CONSIDER_BUYING: "positive",
  CONSIDER_ADDING: "positive",
  HOLD: "neutral",
  WAIT: "neutral",
  NO_ACTION_NEEDED: "neutral",
  CONSIDER_REDUCING: "caution",
  STAY_AWAY: "caution",
  CONSIDER_SELLING: "negative",
};

const CONFIDENCE_LABEL: Record<HumanActionConfidenceBand, string> = {
  LOW: "Low confidence",
  MODERATE: "Moderate confidence",
  HIGH: "High confidence",
};

const URGENCY_LABEL: Record<HumanActionUrgency, string> = {
  LOW: "Low urgency",
  MEDIUM: "Medium urgency",
  HIGH: "High urgency",
  CRITICAL: "Critical",
};

export type HumanActionPresentation = {
  action: HumanAction;
  /** `HUMAN_ACTION_LABEL[action]` — "Consider buying," never the raw enum (Phase 3). */
  label: string;
  tone: HumanActionTone;
  /** The single primary reason, 1-2 sentences (Phase 19) — card default. */
  reason: string;
  /** Additional plain-language reasons — drawer/detail only, never dumped onto a compact card. */
  supportingReasons: string[];
  cautionReasons: string[];
  watchNext: string[];
  whatWouldChange: string[];
  confidenceLabel: string;
  /** 0-100 — the real underlying score, never a per-band fixed constant. */
  confidencePercent: number;
  urgency: HumanActionUrgency;
  urgencyLabel: string;
  /** Present only when this decision concerns an already-owned position (Phase 11) — lets a card/drawer show "You hold this" context without re-deriving it from `positionContext` itself. */
  ownershipContext: "owned" | "unowned";
  /** True when a critical-contradiction/invalidation override produced this decision (Phase 24/32) — a UI may use this to justify a strong action appearing without the usual buildup. */
  isCriticalOverride: boolean;
};

export function buildHumanActionPresentation(decision: HumanActionDecision): HumanActionPresentation {
  return {
    action: decision.action,
    label: HUMAN_ACTION_LABEL[decision.action],
    tone: TONE_BY_ACTION[decision.action],
    reason: decision.reason,
    supportingReasons: decision.supportingReasons.map((r) => r.text),
    cautionReasons: decision.cautionReasons.map((r) => r.text),
    watchNext: decision.watchNext,
    whatWouldChange: decision.whatWouldChangeDecision,
    confidenceLabel: CONFIDENCE_LABEL[decision.confidence],
    confidencePercent: decision.confidenceScore,
    urgency: decision.urgency,
    urgencyLabel: URGENCY_LABEL[decision.urgency],
    ownershipContext: decision.positionContext ? "owned" : "unowned",
    isCriticalOverride: decision.criticalOverrideApplied,
  };
}
