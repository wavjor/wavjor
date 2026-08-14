import "server-only";
import { buildSmartAlertFromTransition } from "@/features/smart-alerts/builder";
import { applyAlertDeliveryPolicy, SYMBOL_COOLDOWN_MINUTES } from "@/features/smart-alerts/delivery-policy";
import { getSmartAlertRepository } from "@/features/smart-alerts/persistence";
import type { SmartAlertRepository } from "@/features/smart-alerts/in-memory-repository";
import type { SmartAlert, SmartAlertCategory, SmartAlertSeverity } from "@/features/smart-alerts/types";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";

/**
 * Smart Alerts V2 — the orchestrating entry point (Phase 36). Runs AFTER
 * Decision Tracking's own persistence succeeded (the caller supplies
 * exactly the `materialTransitions`/`snapshots` that run already produced —
 * this module never re-evaluates Human Action policy, never re-reads
 * Radar/Signal state, and performs zero provider/LLM calls). Same
 * fail-closed discipline as `decision-tracking/service.ts`: cooldown state
 * is read first; alerts are only persisted when that read genuinely
 * succeeded, and any individual write failure is isolated (mirrors
 * `radar-notifications/service.ts`'s per-candidate try/catch) so one bad
 * write never silently drops every other alert this run produced.
 */

/** Comfortably wider than `SYMBOL_COOLDOWN_MINUTES` so a cooldown boundary is never missed by a read that's too narrow. */
const COOLDOWN_LOOKBACK_MINUTES = SYMBOL_COOLDOWN_MINUTES * 2;

const ZERO_BY_SEVERITY: Record<SmartAlertSeverity, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
const ZERO_BY_CATEGORY: Record<SmartAlertCategory, number> = {
  POSITION_RISK: 0,
  POSITION_RECOVERY: 0,
  NEW_OPPORTUNITY: 0,
  OPPORTUNITY_WEAKENED: 0,
  DECISION_CHANGED: 0,
  THESIS_WARNING: 0,
  PROFILE_OR_PORTFOLIO_RISK: 0,
  SYSTEM_STATUS: 0,
};

export type RunSmartAlertsResult = {
  /** Phase 56 observability counters — structured counts only, never user P/L amounts or free-text summaries. */
  smartAlertEvaluated: number;
  smartAlertCreated: number;
  smartAlertSuppressed: number;
  bySeverity: Record<SmartAlertSeverity, number>;
  byCategory: Record<SmartAlertCategory, number>;
  notificationEligibleCount: number;
  persisted: boolean;
  warnings: string[];
};

export async function runSmartAlerts(params: {
  userId: string;
  now: string;
  /** This run's material `DecisionTransition`s only — a non-material transition is never passed in (the caller, e.g. `decision-tracking/service.ts`'s `materialTransitions`, already guarantees this). */
  transitions: DecisionTransition[];
  /** This run's resulting `DecisionSnapshot`s, keyed by symbol — the ownership/weight/confidence context for each transition, read directly rather than re-fetched. */
  snapshotsBySymbol: ReadonlyMap<string, DecisionSnapshot>;
  decisionReady: boolean;
  /** Injectable for tests; defaults to the Supabase-backed repository. */
  repository?: SmartAlertRepository;
}): Promise<RunSmartAlertsResult> {
  const warnings: string[] = [];

  if (params.transitions.length === 0) {
    return {
      smartAlertEvaluated: 0,
      smartAlertCreated: 0,
      smartAlertSuppressed: 0,
      bySeverity: { ...ZERO_BY_SEVERITY },
      byCategory: { ...ZERO_BY_CATEGORY },
      notificationEligibleCount: 0,
      persisted: true,
      warnings,
    };
  }

  let repository: SmartAlertRepository | null = params.repository ?? null;
  let cooldownMap: ReadonlyMap<string, string> = new Map();
  let cooldownStateLoaded = false;
  try {
    repository = repository ?? getSmartAlertRepository();
    const lookbackIso = new Date(Date.parse(params.now) - COOLDOWN_LOOKBACK_MINUTES * 60_000).toISOString();
    cooldownMap = await repository.listRecentAlertTimestampsBySymbol(params.userId, lookbackIso);
    cooldownStateLoaded = true;
  } catch (error) {
    console.error(
      "[smart-alerts/service] loading cooldown state failed — evaluating without cooldown context, nothing will be persisted",
      error,
    );
    warnings.push("cooldown-state-unavailable");
  }

  const candidates: SmartAlert[] = [];
  for (const transition of params.transitions) {
    const snapshot = params.snapshotsBySymbol.get(transition.symbol);
    if (!snapshot) continue; // defensive — every material transition this run produced has a corresponding new snapshot
    const alert = buildSmartAlertFromTransition({
      transition,
      owned: snapshot.owned,
      positionWeightPercent: snapshot.positionWeightPercent,
      currentConfidenceScore: snapshot.humanActionConfidenceScore,
      decisionReady: params.decisionReady,
      now: params.now,
    });
    if (alert) candidates.push(alert);
  }

  const finalAlerts = applyAlertDeliveryPolicy({
    alerts: candidates,
    recentAlertAtBySymbol: cooldownMap,
    now: params.now,
  });

  // Phase 18/41 — this codebase has no dedicated Activity/history surface
  // yet (every existing notification source — price alerts, AI-signal,
  // radar-notifications — only ever writes a row when it's genuinely
  // notify-worthy, never as a generic activity log). Writing an
  // ACTIVITY_ONLY-level alert into the SAME `notifications` table
  // `NotificationsMenu` reads unfiltered would defeat Smart Alerts' own
  // noise-suppression goal at the UI layer. So only DASHBOARD/NOTIFICATION/
  // URGENT_NOTIFICATION-level alerts are persisted this phase — an
  // ACTIVITY_ONLY alert is still fully classified (visible in this run's
  // own counts below) but not written anywhere durable, exactly matching
  // Phase 18's own "future Activity route can consume them if such a
  // surface exists" framing.
  let created = 0;
  let persisted = false;
  if (cooldownStateLoaded && repository) {
    persisted = true;
    for (const alert of finalAlerts) {
      if (alert.deliveryLevel === "ACTIVITY_ONLY") continue;
      try {
        const result = await repository.writeAlert(params.userId, alert);
        if (result.created) created += 1;
      } catch (error) {
        console.error(
          "[smart-alerts/service] alert write failed — best-effort, other alerts this run are unaffected",
          { errorMessage: error instanceof Error ? error.message : String(error), symbol: alert.symbol, sourceEventId: alert.sourceEventId },
        );
        warnings.push("write-failed");
      }
    }
  }

  const bySeverity: Record<SmartAlertSeverity, number> = { ...ZERO_BY_SEVERITY };
  const byCategory: Record<SmartAlertCategory, number> = { ...ZERO_BY_CATEGORY };
  let notificationEligibleCount = 0;
  for (const alert of finalAlerts) {
    bySeverity[alert.severity] += 1;
    byCategory[alert.category] += 1;
    if (alert.notificationEligible) notificationEligibleCount += 1;
  }

  return {
    smartAlertEvaluated: finalAlerts.length,
    smartAlertCreated: created,
    smartAlertSuppressed: finalAlerts.length - notificationEligibleCount,
    bySeverity,
    byCategory,
    notificationEligibleCount,
    persisted,
    warnings,
  };
}
