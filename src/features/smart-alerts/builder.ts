import type { DecisionTransition } from "@/features/decision-tracking/types";
import {
  classifyPersonalImpact,
  classifySmartAlertCategory,
  classifySmartAlertSeverity,
  classifySmartAlertTone,
  STRONG_OPPORTUNITY_CONFIDENCE_FLOOR,
} from "@/features/smart-alerts/policy";
import { classifySmartAlertEligibility } from "@/features/smart-alerts/eligibility";
import { buildSmartAlertSummary, buildSmartAlertTitle } from "@/features/smart-alerts/copy";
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
