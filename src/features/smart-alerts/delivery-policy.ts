import type { SmartAlert, SmartAlertPersonalImpact, SmartAlertSeverity } from "@/features/smart-alerts/types";

/**
 * Smart Alerts V2 Phase 19/20/21/22/31/32/33 — cooldown, flood control, and
 * batch prioritization. Deduplication itself (Phase 19/27/28: "repeated
 * evaluation no duplicate") is NOT handled here — it's structurally
 * guaranteed one layer down, by `sourceEventId` being deterministic from
 * `DecisionTransition.eventId` (itself already idempotent) and written via
 * the same `notifications` upsert-ignore pattern `radar-notifications`
 * already established. What lives here is the SEPARATE concern of multiple
 * DIFFERENT real transitions on the same symbol (or across many symbols)
 * competing for a bounded number of actual notification sends.
 */

/** Phase 31 — a second, DIFFERENT transition on the same symbol within this window has its notification eligibility downgraded to activity-only; CRITICAL always bypasses (explicit Phase 31 rule: "never suppress a CRITICAL escalation"). */
export const SYMBOL_COOLDOWN_MINUTES = 30;

/** Phase 32/33 — bounded notification sends per evaluation batch; CRITICAL/HIGH are never subject to this cap (Phase 32: "Do not hide critical owned-position alerts" — extended to HIGH, since Phase 4 already reserves HIGH for genuinely material owned-risk/strong-opportunity cases). */
export const MAX_NOTIFICATIONS_PER_EVALUATION = 3;

const SEVERITY_RANK: Record<SmartAlertSeverity, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const IMPACT_RANK: Record<SmartAlertPersonalImpact, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Phase 33's exact sort: severity, then owned/personal impact, then recency. */
export function compareAlertPriority(a: SmartAlert, b: SmartAlert): number {
  if (SEVERITY_RANK[a.severity] !== SEVERITY_RANK[b.severity]) return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
  if (IMPACT_RANK[a.personalImpact] !== IMPACT_RANK[b.personalImpact]) return IMPACT_RANK[a.personalImpact] - IMPACT_RANK[b.personalImpact];
  return b.createdAt.localeCompare(a.createdAt);
}

function downgradeToActivityOnly(alert: SmartAlert): SmartAlert {
  return { ...alert, dashboardEligible: false, notificationEligible: false, deliveryLevel: "ACTIVITY_ONLY" };
}

/**
 * Phase 31 — per-symbol cooldown. `recentAlertAtBySymbol` is the most
 * recent PRIOR alert's `createdAt` for each symbol (from already-persisted
 * history — this function performs no I/O itself, the caller supplies it).
 * A CRITICAL alert is never touched, matching the task's own named example
 * exactly (a HIGH reduce at 09:00 followed by a CRITICAL sell at 09:20 must
 * still notify immediately even though it's the same symbol 20 minutes
 * later).
 */
export function applySymbolCooldown(params: {
  alerts: SmartAlert[];
  recentAlertAtBySymbol: ReadonlyMap<string, string>;
  now: string;
}): SmartAlert[] {
  const nowMs = Date.parse(params.now);
  return params.alerts.map((alert) => {
    if (alert.severity === "CRITICAL") return alert;
    if (!alert.symbol || !alert.notificationEligible) return alert;
    const lastAt = params.recentAlertAtBySymbol.get(alert.symbol);
    if (!lastAt) return alert;
    const minutesSince = (nowMs - Date.parse(lastAt)) / 60_000;
    if (minutesSince >= 0 && minutesSince < SYMBOL_COOLDOWN_MINUTES) {
      return downgradeToActivityOnly(alert);
    }
    return alert;
  });
}

/**
 * Phase 32/33 — cross-symbol flood control for one evaluation batch.
 * CRITICAL/HIGH alerts always pass through untouched (never bounded, never
 * reordered out); every other notification-eligible alert competes for the
 * remaining `MAX_NOTIFICATIONS_PER_EVALUATION` slots, ranked by
 * `compareAlertPriority`. Losers are downgraded to activity-only — never
 * dropped from the return value entirely (Phase 22: "Do not delete
 * history").
 */
export function applyFloodControl(alerts: SmartAlert[]): SmartAlert[] {
  // CRITICAL/HIGH alerts are never bounded/reordered out — only every other
  // notification-eligible alert competes for the bounded slots below.
  const competing = alerts
    .filter((a) => a.severity !== "CRITICAL" && a.severity !== "HIGH" && a.notificationEligible)
    .sort(compareAlertPriority);
  const allowedIds = new Set(competing.slice(0, MAX_NOTIFICATIONS_PER_EVALUATION).map((a) => a.id));

  return alerts
    .map((alert) => {
      if (alert.severity === "CRITICAL" || alert.severity === "HIGH") return alert;
      if (!alert.notificationEligible) return alert;
      return allowedIds.has(alert.id) ? alert : downgradeToActivityOnly(alert);
    })
    .sort(compareAlertPriority);
}

/** The one entry point `service.ts` calls — cooldown first (per-symbol), then flood control (cross-symbol batch cap), then final priority order. */
export function applyAlertDeliveryPolicy(params: {
  alerts: SmartAlert[];
  recentAlertAtBySymbol: ReadonlyMap<string, string>;
  now: string;
}): SmartAlert[] {
  const afterCooldown = applySymbolCooldown({
    alerts: params.alerts,
    recentAlertAtBySymbol: params.recentAlertAtBySymbol,
    now: params.now,
  });
  return applyFloodControl(afterCooldown);
}
