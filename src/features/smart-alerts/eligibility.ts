import type { SmartAlertDeliveryLevel, SmartAlertSeverity } from "@/features/smart-alerts/types";

/**
 * Smart Alerts V2 Phase 16/17/30 — explicit delivery-eligibility policy,
 * kept structurally separate from severity classification (`policy.ts`):
 * severity answers "how big is this," eligibility answers "how far is this
 * allowed to travel." A LOW alert always exists (activity history), never
 * an external notification by default (Phase 30) — this is the primary
 * anti-spam mechanism, not a client-side filter.
 */

export type SmartAlertEligibility = {
  requiresAttention: boolean;
  dashboardEligible: boolean;
  notificationEligible: boolean;
  deliveryLevel: SmartAlertDeliveryLevel;
};

export function classifySmartAlertEligibility(params: {
  severity: SmartAlertSeverity;
  owned: boolean;
  /** Phase 30 — an unowned, unusually strong opportunity can still earn a MEDIUM notification; every other MEDIUM alert needs real ownership. Computed by the caller (`builder.ts`), which already has the confidence/profile context — this module never re-derives it. */
  isStrongOpportunity: boolean;
}): SmartAlertEligibility {
  const { severity, owned, isStrongOpportunity } = params;

  if (severity === "CRITICAL") {
    return { requiresAttention: true, dashboardEligible: true, notificationEligible: true, deliveryLevel: "URGENT_NOTIFICATION" };
  }
  if (severity === "HIGH") {
    return { requiresAttention: true, dashboardEligible: true, notificationEligible: true, deliveryLevel: "NOTIFICATION" };
  }
  if (severity === "MEDIUM") {
    const notificationEligible = owned || isStrongOpportunity;
    return {
      requiresAttention: owned,
      dashboardEligible: notificationEligible,
      notificationEligible,
      deliveryLevel: notificationEligible ? "NOTIFICATION" : "ACTIVITY_ONLY",
    };
  }
  // LOW — Phase 30: never an external notification by default. Phase 42:
  // may not even need a visible severity label — never dashboard-eligible.
  return { requiresAttention: false, dashboardEligible: false, notificationEligible: false, deliveryLevel: "ACTIVITY_ONLY" };
}
