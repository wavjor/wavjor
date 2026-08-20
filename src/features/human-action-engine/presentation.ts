import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type {
  HumanAction,
  HumanActionConfidenceBand,
  HumanActionDecision,
  HumanActionUrgency,
} from "@/features/human-action-engine/types";
import { DECISION_BASIS_LABEL } from "@/features/human-action-engine/decision-basis";
import type { DecisionBasis } from "@/features/human-action-engine/decision-basis";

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

/**
 * Production Semantic Fix (Opportunities staleness audit, Part C) — the
 * ONE place "did the action itself just change" text is generated, kept
 * structurally separate from `reason` ("why does this action exist"). Never
 * concatenated into `reason` — a UI renders this as its own secondary line
 * only when `stabilityHeld` is true.
 */
export const STABILITY_UNCHANGED_LABEL = "No meaningful change since the last evaluation.";

/**
 * Production Semantic Fix (Opportunities staleness audit, Part C) — the
 * honest copy for a legacy `DecisionSnapshot` row whose `reason` was never
 * persisted (pre-"Production Decision Consistency Fix" schema, normalized
 * to `""` by `decision-tracking/snapshot-normalize.ts`). Never contradictory
 * filler, never a fabricated cause — an explicit admission of missing data.
 */
export const REASON_UNAVAILABLE_TEXT = "Reason unavailable from this older evaluation.";

/**
 * Exported (Dashboard Intelligence Consolidation V2) so the Dashboard "Today"
 * composer can derive tone directly from a persisted `DecisionSnapshot.action`
 * without recomputing a full `HumanActionDecision` — same single source of
 * truth, never a second copy of this table.
 *
 * Final Design Implementation Pass — bucket assignments per the design
 * spec's explicit action-color grouping (BUY/ADD = emerald, SELL/REDUCE =
 * coral, WAIT/STAY_AWAY = amber, HOLD/NO_ACTION_NEEDED = slate). Presentation-
 * only: the underlying `HumanAction` decision itself is completely
 * unchanged — this only decides which of the 4 tone buckets renders which
 * color (see `globals.css`'s `--action-*` tokens).
 */
export const TONE_BY_ACTION: Record<HumanAction, HumanActionTone> = {
  CONSIDER_BUYING: "positive",
  CONSIDER_ADDING: "positive",
  HOLD: "neutral",
  NO_ACTION_NEEDED: "neutral",
  WAIT: "caution",
  STAY_AWAY: "caution",
  CONSIDER_REDUCING: "negative",
  CONSIDER_SELLING: "negative",
};

/**
 * Product Shell / Legacy Cleanup Pass — Radar Detail's "Önerilen" section
 * needs a natural-sentence phrasing of the recommendation, not just the raw
 * `HUMAN_ACTION_LABEL` badge text repeated. This is a PURE re-phrasing of
 * the already-decided `action` enum — it invents no price, amount, or
 * position-size figure the engine didn't produce (per this pass's explicit
 * instruction: if the engine only says CONSIDER_SELLING, the recommendation
 * text must stay "Consider selling this position," never a fabricated
 * target/quantity).
 */
export const HUMAN_ACTION_RECOMMENDATION_SENTENCE: Record<HumanAction, string> = {
  CONSIDER_BUYING: "Consider opening a new position.",
  CONSIDER_ADDING: "Consider adding to this position.",
  HOLD: "Hold this position as-is.",
  CONSIDER_REDUCING: "Consider reducing this position.",
  CONSIDER_SELLING: "Consider selling this position.",
  WAIT: "Wait — no action for now.",
  STAY_AWAY: "Stay away from this asset for now.",
  NO_ACTION_NEEDED: "No action needed right now.",
};

export const CONFIDENCE_LABEL: Record<HumanActionConfidenceBand, string> = {
  LOW: "Low confidence",
  MODERATE: "Moderate confidence",
  HIGH: "High confidence",
};

export const URGENCY_LABEL: Record<HumanActionUrgency, string> = {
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
  /** Raw band — Locale-Aware Decision Presentation V1: lets a render site translate via the `confidenceBand` i18n namespace instead of consuming `confidenceLabel`'s baked English. `confidenceLabel` is kept for any not-yet-migrated consumer. */
  confidence: HumanActionConfidenceBand;
  /** 0-100 — the real underlying score, never a per-band fixed constant. */
  confidencePercent: number;
  urgency: HumanActionUrgency;
  urgencyLabel: string;
  /** Present only when this decision concerns an already-owned position (Phase 11) — lets a card/drawer show "You hold this" context without re-deriving it from `positionContext` itself. */
  ownershipContext: "owned" | "unowned";
  /** True when a critical-contradiction/invalidation override produced this decision (Phase 24/32) — a UI may use this to justify a strong action appearing without the usual buildup. */
  isCriticalOverride: boolean;
  /** Production Semantic + Risk-Fit Cleanup V1 Phase 2 — is this action mainly about market evidence, personal risk fit, this position, concentration, or capital? Answers "why" at a glance, before reading any evidence detail. */
  decisionBasis: DecisionBasis;
  decisionBasisLabel: string;
  /**
   * Opportunities staleness audit Part C — true when this evaluation held
   * the action steady via `stability.ts`'s hysteresis rather than a fresh
   * policy read. A DIFFERENT concept than "is this data old" (see
   * `RadarIntelligencePresentation.actionFreshness`): a same-tick,
   * just-evaluated card can still be `stabilityHeld: true` (evidence
   * checked seconds ago, found unchanged).
   */
  stabilityHeld: boolean;
  /** `STABILITY_UNCHANGED_LABEL` when `stabilityHeld`, else `null` — the ONLY place "nothing changed" text belongs; never folded into `reason`. */
  stabilityStatusLabel: string | null;
};

export function buildHumanActionPresentation(
  decision: HumanActionDecision,
): HumanActionPresentation {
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
    confidence: decision.confidence,
    confidencePercent: decision.confidenceScore,
    urgency: decision.urgency,
    urgencyLabel: URGENCY_LABEL[decision.urgency],
    ownershipContext: decision.positionContext ? "owned" : "unowned",
    isCriticalOverride: decision.criticalOverrideApplied,
    decisionBasis: decision.decisionBasis,
    decisionBasisLabel: DECISION_BASIS_LABEL[decision.decisionBasis],
    stabilityHeld: decision.stabilityHeld,
    stabilityStatusLabel: decision.stabilityHeld ? STABILITY_UNCHANGED_LABEL : null,
  };
}

/**
 * Production Decision Consistency Fix Phase 10/36 — the one place a raw
 * `confidencePercent` becomes display text. A bare "0%" on a strong action
 * (CONSIDER_BUYING/ADDING/REDUCING/SELLING) reads as "Wavjor has no
 * confidence in this," which is misleading when the score floored to 0
 * precisely BECAUSE the evidence was decisive enough to trigger a critical
 * override (e.g. a rapidly-deteriorating thesis) — the true state is the
 * opposite of "no confidence." Never presents false precision either way:
 * a genuine floor-to-0 that is NOT a critical override is flagged as
 * "unavailable" rather than a number that looks authoritative but isn't.
 */
export type ConfidenceDisplay = { text: string; isCriticalOverride: boolean };

export function buildConfidenceDisplay(input: {
  confidenceLabel: string;
  confidencePercent: number;
  isCriticalOverride: boolean;
}): ConfidenceDisplay {
  if (input.confidencePercent <= 0) {
    return input.isCriticalOverride
      ? { text: "Critical override", isCriticalOverride: true }
      : { text: "Confidence unavailable", isCriticalOverride: false };
  }
  return {
    text: `${input.confidenceLabel} · ${input.confidencePercent}%`,
    isCriticalOverride: false,
  };
}
