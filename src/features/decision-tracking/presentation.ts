import {
  CONFIDENCE_LABEL,
  URGENCY_LABEL,
  TONE_BY_ACTION,
  STABILITY_UNCHANGED_LABEL,
  REASON_UNAVAILABLE_TEXT,
  type HumanActionPresentation,
} from "@/features/human-action-engine/presentation";
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import { buildWhatWouldChangeDecision } from "@/features/human-action-engine/reasons";
import { DECISION_BASIS_LABEL } from "@/features/human-action-engine/decision-basis";
import type { DecisionSnapshot, DecisionTransition, DecisionTransitionPresentation } from "@/features/decision-tracking/types";

/**
 * Phase 27/28/47 — the deterministic presentation adapter. `null` for a
 * non-material transition (Phase 9): nothing renders "TSLA changed" when
 * nothing actually changed. A UI surface reads this, never `DecisionTransition`
 * fields directly (same "presentation layer only ever consumes a purpose-
 * built shape" discipline as `human-action-engine/presentation.ts`).
 */
export function buildDecisionTransitionPresentation(
  transition: DecisionTransition,
): DecisionTransitionPresentation | null {
  if (!transition.material) return null;

  const fromLabel = transition.from ? HUMAN_ACTION_LABEL[transition.from] : "—";
  const toLabel = HUMAN_ACTION_LABEL[transition.to];

  return {
    headline: transition.recovery ? "Decision recovered" : "Decision changed",
    subheadline: `${fromLabel} → ${toLabel}`,
    explanation: transition.explanation,
    occurredAt: transition.occurredAt,
    severity: transition.severity,
    toAction: transition.to,
  };
}

/**
 * Production Decision Consistency Fix Phase 4 — the canonical resolver's
 * core building block: a full `HumanActionPresentation` built ENTIRELY from
 * an already-persisted `DecisionSnapshot`, never a recomputation. This is
 * what lets Dashboard/Opportunities/Radar/Drawer all render the exact same
 * current action, reason, confidence, and urgency for the same user+symbol
 * — because they're all reading the same one row, not four independent
 * (and, per `stability.ts`'s hysteresis, potentially divergent) engine runs.
 * `whatWouldChange` is the one field not persisted verbatim — it's a pure
 * function of `action` alone (`reasons.ts`), so deriving it here is exactly
 * as accurate as the original decision's own value, never an approximation.
 */
export function buildHumanActionPresentationFromSnapshot(snapshot: DecisionSnapshot): HumanActionPresentation {
  return {
    action: snapshot.action,
    label: HUMAN_ACTION_LABEL[snapshot.action],
    tone: TONE_BY_ACTION[snapshot.action],
    // Opportunities staleness audit Part C — `""` is `snapshot-normalize.ts`'s
    // honest sentinel for a legacy row that never persisted a reason at all
    // (never a real Wavjor decision text); render the explicit "unavailable"
    // admission rather than a blank line or contradictory filler.
    reason: snapshot.reason === "" ? REASON_UNAVAILABLE_TEXT : snapshot.reason,
    supportingReasons: snapshot.supportingReasons,
    cautionReasons: snapshot.cautionReasons,
    watchNext: snapshot.watchNext,
    whatWouldChange: buildWhatWouldChangeDecision(snapshot.action),
    confidenceLabel: CONFIDENCE_LABEL[snapshot.humanActionConfidence],
    confidence: snapshot.humanActionConfidence,
    confidencePercent: snapshot.humanActionConfidenceScore,
    urgency: snapshot.urgency,
    urgencyLabel: URGENCY_LABEL[snapshot.urgency],
    ownershipContext: snapshot.owned ? "owned" : "unowned",
    isCriticalOverride: snapshot.criticalOverrideApplied,
    decisionBasis: snapshot.decisionBasis,
    decisionBasisLabel: DECISION_BASIS_LABEL[snapshot.decisionBasis],
    stabilityHeld: snapshot.stabilityHeld,
    stabilityStatusLabel: snapshot.stabilityHeld ? STABILITY_UNCHANGED_LABEL : null,
  };
}

/**
 * Production Decision Consistency Fix Phase 5 — deterministic freshness: a
 * snapshot is safe to present as canonical only when it's at least as
 * recent as the Radar evaluation being rendered alongside it. Decision
 * Tracking runs in the SAME background-orchestration tick immediately after
 * Radar persists (same `now`), so in the common case this is an equality
 * check; it only ever rejects a snapshot when the Radar record has moved
 * past what Decision Tracking last evaluated for this symbol (e.g. this
 * symbol lost decision-tracking eligibility on a later tick) — never a
 * source of false staleness under normal operation.
 */
export function isSnapshotFreshForRecord(snapshot: DecisionSnapshot, recordLastObservedAt: string): boolean {
  return new Date(snapshot.observedAt).getTime() >= new Date(recordLastObservedAt).getTime();
}
