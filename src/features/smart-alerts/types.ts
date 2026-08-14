import type { HumanAction } from "@/features/human-action-engine/types";
import type { DecisionEventReasonCode } from "@/features/decision-tracking/types";

/**
 * Smart Alerts V2 — deterministic, decision-aware alerting over
 * Position Protection & Decision Tracking V1's already-persisted
 * `DecisionTransition`/`DecisionSnapshot` rows. `SmartAlert` is a NEW,
 * ADDITIVE domain concept — the classification/eligibility/delivery layer
 * sitting ABOVE `DecisionTransition`, never a replacement or reinterpretation
 * of it. `DecisionTransition.severity` (Position Protection V1, already
 * production-live) answers "how big was this for Dashboard-priority
 * purposes"; `SmartAlert.severity` answers a DIFFERENT question — "how
 * urgently should Wavjor interrupt this user" — and is deliberately computed
 * by its own policy (`policy.ts`), not read verbatim from
 * `DecisionTransition.severity`. The two disagree in a few cases by design
 * (e.g. CONSIDER_BUYING -> WAIT ranks HIGH for Dashboard tiering but only
 * MEDIUM for notification urgency) — see `policy.ts`'s own doc comment for
 * the full reasoning.
 */

export type SmartAlertSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

/** Phase 3 — deliberately small. `SYSTEM_STATUS`/`PROFILE_OR_PORTFOLIO_RISK` are reserved vocabulary this phase's own classifier never produces (see `policy.ts`), kept in the enum so a future phase can extend without a type migration. */
export type SmartAlertCategory =
  | "POSITION_RISK"
  | "POSITION_RECOVERY"
  | "NEW_OPPORTUNITY"
  | "OPPORTUNITY_WEAKENED"
  | "DECISION_CHANGED"
  | "THESIS_WARNING"
  | "PROFILE_OR_PORTFOLIO_RISK"
  | "SYSTEM_STATUS";

/** Phase 28/29 — deliberately separate from `severity`: a HIGH-severity alert can be POSITIVE (a very strong new opportunity), a MEDIUM one can be RISK. Never conflated into one field. */
export type SmartAlertTone = "POSITIVE" | "CAUTION" | "RISK" | "NEUTRAL";

/** Phase 16 — alert EXISTENCE is separate from DELIVERY. Every `SmartAlert` is persisted (activity history); this is how far it's additionally allowed to travel. */
export type SmartAlertDeliveryLevel =
  | "ACTIVITY_ONLY"
  | "DASHBOARD"
  | "NOTIFICATION"
  | "URGENT_NOTIFICATION";

export type SmartAlertPersonalImpact = "LOW" | "MEDIUM" | "HIGH";

/**
 * The canonical Smart Alert contract (Phase 2). Every field is derived from
 * already-persisted `DecisionTransition`/`DecisionSnapshot` data — this
 * module computes no market truth, recomputes no Human Action policy, and
 * calls no provider/LLM.
 */
export type SmartAlert = {
  /** = `dedupKey` — kept as its own field to match the task's own contract naming; genuinely identical to `dedupKey` (documented, not two competing identities). */
  id: string;
  userId: string;
  symbol: string | null;

  severity: SmartAlertSeverity;
  category: SmartAlertCategory;
  tone: SmartAlertTone;

  title: string;
  summary: string;

  action: HumanAction | null;
  previousAction: HumanAction | null;

  /** The originating `DecisionTransition.eventId` — `null` for a non-transition (thesis-warning) alert. */
  decisionTransitionId: string | null;
  /** The `notifications.source_event_id` this alert writes/upserts against — deterministic from `decisionTransitionId` (Phase 35), never randomly generated. */
  sourceEventId: string;

  owned: boolean;
  personalImpact: SmartAlertPersonalImpact;

  requiresAttention: boolean;
  dashboardEligible: boolean;
  notificationEligible: boolean;
  deliveryLevel: SmartAlertDeliveryLevel;

  /** A small, deterministic subset of `DecisionEventReasonCode` (when this alert has a real transition) plus this module's own alert-specific codes (see `policy.ts`). Never a raw internal score. */
  reasonCodes: (DecisionEventReasonCode | SmartAlertReasonCode)[];

  createdAt: string;
  /** `null` unless this alert type has a natural staleness window (Phase 21) — this phase does not set one; superseding is handled by `supersession.ts` instead. */
  expiresAt: string | null;

  dedupKey: string;
  version: number;
};

/** Phase 13 — reasons unique to Smart Alerts' own policy layer, never overlapping `DecisionEventReasonCode`'s vocabulary. */
export type SmartAlertReasonCode =
  | "CRITICAL_OVERRIDE"
  | "OWNED_POSITION"
  | "STRONG_OPPORTUNITY"
  | "THESIS_DETERIORATION_NO_ACTION_CHANGE";
