import { resolveOwnedAction, resolveUnownedAction, type PolicyOutcome } from "@/features/human-action-engine/action-policy";
import { applyStability } from "@/features/human-action-engine/stability";
import { reconcileWithTechnicalGuidance } from "@/features/human-action-engine/technical-compat";
import { computeHumanActionConfidenceResult } from "@/features/human-action-engine/confidence";
import { computeUrgency } from "@/features/human-action-engine/urgency";
import {
  buildCautionReasons,
  buildWatchNext,
  buildWhatWouldChangeDecision,
  primaryReasonText,
} from "@/features/human-action-engine/reasons";
import { classifyDecisionBasis } from "@/features/human-action-engine/decision-basis";
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { ActionReason, HumanAction, HumanActionDecision, HumanActionInput } from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 — Human Action Engine composer. SHADOW MODE
 * (Phase 47): pure, deterministic, zero I/O, called by nothing in
 * production. Composes `action-policy.ts` (the core gate), `stability.ts`
 * (hysteresis), `technical-compat.ts` (conflict-safe reconciliation with
 * the existing `DecisionGuidanceAction`), `confidence.ts`, `urgency.ts`,
 * and `reasons.ts` into one `HumanActionDecision` — never a second
 * evidence/thesis computation (Phase 6, 54).
 */
export const HUMAN_ACTION_ENGINE_VERSION = 1;

function resolveOwnedFallback(): PolicyOutcome {
  return {
    action: "HOLD",
    reasons: [
      {
        category: "LOW_EVIDENCE_COVERAGE",
        text: "Position details are unavailable right now, so Wavjor is holding to a conservative default.",
      },
    ],
    criticalOverrideApplied: false,
  };
}

/**
 * When stability or technical-guidance reconciliation changes the FINAL
 * action away from the raw policy's own output, the policy's original
 * reasons (which explain the raw action, not the final one) would be
 * misleading if shown verbatim — build a reason that honestly describes
 * what happened instead.
 */
function reasonsForFinalAction(
  finalAction: HumanAction,
  rawOutcome: PolicyOutcome,
  stabilityHeld: boolean,
  technicalConflict: boolean,
  technicalDowngraded: boolean,
): ActionReason[] {
  if (finalAction === rawOutcome.action) return rawOutcome.reasons;

  if (stabilityHeld) {
    // Production Semantic Fix (Opportunities staleness audit) — a stability
    // hold must never overwrite the substantive reason the HELD action
    // exists for with pure "nothing changed" text; that observation belongs
    // on `stabilityHeld`/the presentation layer's separate stability status
    // (`human-action-engine/presentation.ts`), never inside the primary
    // `reason` a card renders as if it were the cause. `rawOutcome.reasons`
    // can't be reused here either — they explain `rawOutcome.action` (the
    // action raw policy would pick WITHOUT hysteresis), which is, by
    // definition, a different action than `finalAction` in this branch, so
    // showing them verbatim would misattribute cause. An empty array is the
    // honest choice: `primaryReasonText`/`classifyDecisionBasis` already
    // define a deterministic, non-fabricated per-action fallback for
    // exactly this "no real reasons available" case (Phase 28/58's own
    // vocabulary), never a new invented Sell/Reduce reason.
    return [];
  }
  if (technicalDowngraded) {
    return [
      {
        category: "WAITING_FOR_CONFIRMATION",
        text: "Wavjor's broader read doesn't yet fully support a stronger action here.",
      },
    ];
  }
  return rawOutcome.reasons;
}

export function buildHumanActionDecision(input: HumanActionInput): HumanActionDecision {
  const rawOutcome: PolicyOutcome = input.isHeld
    ? input.position
      ? resolveOwnedAction(input.thesisContext, input.personalContext, input.position)
      : resolveOwnedFallback()
    : resolveUnownedAction(input.thesisContext, input.personalContext);

  const { action: stableAction, stabilityHeld } = applyStability(
    rawOutcome.action,
    rawOutcome.criticalOverrideApplied,
    input.thesisContext,
    input.previous,
  );

  const { action: finalAction, technicalConflict } = reconcileWithTechnicalGuidance(
    stableAction,
    input.technicalGuidance,
    rawOutcome.criticalOverrideApplied,
  );

  const technicalDowngraded = technicalConflict && finalAction !== stableAction;
  const reasons = reasonsForFinalAction(finalAction, rawOutcome, stabilityHeld, technicalConflict, technicalDowngraded);

  const { band: confidence, score: confidenceScore } = computeHumanActionConfidenceResult(
    finalAction,
    input.thesisContext,
    input.personalContext,
    input.position,
  );
  const urgency = computeUrgency(finalAction, input.thesisContext, rawOutcome.criticalOverrideApplied);

  const cautionReasons = buildCautionReasons(finalAction, input.thesisContext, input.personalContext, input.position);
  const supportingReasons = reasons.slice(1);
  const reason = primaryReasonText(finalAction, reasons);
  const decisionBasis = classifyDecisionBasis(reasons);

  return {
    assetSymbol: input.assetSymbol,
    action: finalAction,
    actionLabel: HUMAN_ACTION_LABEL[finalAction],
    confidence,
    confidenceScore,
    urgency,
    reason,
    supportingReasons,
    cautionReasons,
    decisionBasis,
    watchNext: buildWatchNext(finalAction),
    whatWouldChangeDecision: buildWhatWouldChangeDecision(finalAction),
    positionContext: input.position,
    evidenceContext: {
      agreementBand: input.thesisContext.health.agreement.band,
      coverageFamilyCount: input.thesisContext.health.coverage.independentFamilyCount,
      contradictionSeverity: input.thesisContext.health.contradiction.severity,
    },
    thesisContext: input.thesisContext,
    personalContext: input.personalContext,
    criticalOverrideApplied: rawOutcome.criticalOverrideApplied,
    stabilityHeld,
    technicalGuidance: input.technicalGuidance,
    technicalConflict,
    generatedAt: input.now,
    version: HUMAN_ACTION_ENGINE_VERSION,
  };
}
