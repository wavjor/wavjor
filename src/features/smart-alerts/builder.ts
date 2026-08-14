import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import {
  classifyPersonalImpact,
  classifySmartAlertCategory,
  classifySmartAlertSeverity,
  classifySmartAlertTone,
  STRONG_OPPORTUNITY_CONFIDENCE_FLOOR,
} from "@/features/smart-alerts/policy";
import { classifySmartAlertEligibility } from "@/features/smart-alerts/eligibility";
import { buildSmartAlertSummary, buildSmartAlertTitle, buildThesisWarningSummary } from "@/features/smart-alerts/copy";
import type { SmartAlert, SmartAlertReasonCode } from "@/features/smart-alerts/types";
import type { DecisionEventReasonCode } from "@/features/decision-tracking/types";

/**
 * Smart Alerts V2 — the ONE composer from a real `DecisionTransition` to a
 * `SmartAlert`. Pure, zero I/O. Never called for a non-material transition
 * (Phase 15/48/49 — `HOLD -> HOLD`/`WAIT -> WAIT` never even reach this
 * function) and never for a baseline (`from: null`) transition (Phase 8's
 * own "never fabricate a first-evaluation alert" discipline, mirrored here
 * exactly as it is in `decision-tracking/transition.ts`).
 */

export const SMART_ALERT_VERSION = 1;

function sourceEventIdFor(transition: DecisionTransition): string {
  return `smart-alert:${transition.eventId}`;
}

export function buildSmartAlertFromTransition(params: {
  transition: DecisionTransition;
  owned: boolean;
  positionWeightPercent: number | null;
  /** The NEW action's own real confidence score (0-100) — from the resulting `DecisionSnapshot.humanActionConfidenceScore`, never re-derived. */
  currentConfidenceScore: number;
  /** Phase 30's "strong personalized opportunity" gate also requires a decision-ready profile — an incomplete profile never earns a notification-eligible MEDIUM opportunity alert (Phase 46: never promote a buy signal the user's own profile completeness wouldn't normally support). */
  decisionReady: boolean;
  now: string;
}): SmartAlert | null {
  const { transition } = params;
  if (!transition.material || !transition.from) return null;

  const severity = classifySmartAlertSeverity({
    transition,
    currentConfidenceScore: params.currentConfidenceScore,
  });
  const category = classifySmartAlertCategory(transition);
  const tone = classifySmartAlertTone(transition);
  const personalImpact = classifyPersonalImpact({
    owned: params.owned,
    positionWeightPercent: params.positionWeightPercent,
  });

  const isStrongOpportunity =
    category === "NEW_OPPORTUNITY" &&
    !params.owned &&
    params.decisionReady &&
    params.currentConfidenceScore >= STRONG_OPPORTUNITY_CONFIDENCE_FLOOR;

  const eligibility = classifySmartAlertEligibility({
    severity,
    owned: params.owned,
    isStrongOpportunity,
  });

  const alertReasonCodes: SmartAlertReasonCode[] = [];
  if (transition.criticalOverride) alertReasonCodes.push("CRITICAL_OVERRIDE");
  if (params.owned) alertReasonCodes.push("OWNED_POSITION");
  if (isStrongOpportunity) alertReasonCodes.push("STRONG_OPPORTUNITY");

  const sourceEventId = sourceEventIdFor(transition);
  const reasonCodes: (DecisionEventReasonCode | SmartAlertReasonCode)[] = [
    ...transition.reasonCodes,
    ...alertReasonCodes,
  ];

  return {
    id: sourceEventId,
    userId: transition.userId,
    symbol: transition.symbol,
    severity,
    category,
    tone,
    title: buildSmartAlertTitle(transition.symbol, category),
    summary: buildSmartAlertSummary(transition),
    action: transition.to,
    previousAction: transition.from,
    decisionTransitionId: transition.eventId,
    sourceEventId,
    owned: params.owned,
    personalImpact,
    reasonCodes,
    createdAt: params.now,
    expiresAt: null,
    dedupKey: sourceEventId,
    version: SMART_ALERT_VERSION,
    ...eligibility,
  };
}

/**
 * Smart Alerts V3 (11.1) — the "important but not actionable" case: owned,
 * Human Action UNCHANGED, but real thesis deterioration
 * (`policy.ts`'s `isThesisWarningWorthy`, previously detected but never
 * wired to a builder — this closes that gap). Deliberately always LOW
 * severity / ACTIVITY_ONLY (`eligibility.ts`'s own LOW branch) — this is
 * exactly the "no action change, but this catalyst is worth watching" case,
 * never conflated with a real Human Action transition. `decisionTransitionId`
 * is `null` (no real `DecisionTransition` exists for this — the action never
 * changed), matching that field's own pre-existing doc comment.
 */
export function buildThesisWarningAlert(params: {
  userId: string;
  symbol: string;
  current: DecisionSnapshot;
  owned: boolean;
  now: string;
}): SmartAlert {
  const { userId, symbol, current, owned, now } = params;
  const category = "THESIS_WARNING" as const;
  const severity = "LOW" as const;
  const tone = "CAUTION" as const;
  const personalImpact = classifyPersonalImpact({ owned, positionWeightPercent: current.positionWeightPercent });
  const eligibility = classifySmartAlertEligibility({ severity, owned, isStrongOpportunity: false });
  const sourceEventId = `smart-alert:thesis-warning:${userId}:${symbol}:${current.version}`;
  const reasonCodes: (DecisionEventReasonCode | SmartAlertReasonCode)[] = ["THESIS_DETERIORATION_NO_ACTION_CHANGE"];
  if (owned) reasonCodes.push("OWNED_POSITION");

  return {
    id: sourceEventId,
    userId,
    symbol,
    severity,
    category,
    tone,
    title: buildSmartAlertTitle(symbol, category),
    summary: buildThesisWarningSummary(current),
    action: current.action,
    previousAction: current.action, // unchanged, by construction — this path only fires when the action didn't flip
    decisionTransitionId: null,
    sourceEventId,
    owned,
    personalImpact,
    reasonCodes,
    createdAt: now,
    expiresAt: null,
    dedupKey: sourceEventId,
    version: SMART_ALERT_VERSION,
    ...eligibility,
  };
}
