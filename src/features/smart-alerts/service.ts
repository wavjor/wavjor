import "server-only";
import { buildSmartAlertFromTransition, buildThesisWarningAlert } from "@/features/smart-alerts/builder";
import { isThesisWarningWorthy } from "@/features/smart-alerts/policy";
import { applyAlertDeliveryPolicy, SYMBOL_COOLDOWN_MINUTES } from "@/features/smart-alerts/delivery-policy";
import { applyAlertPreferenceFilter, type SmartAlertPreferences } from "@/features/smart-alerts/preferences";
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
  /** Smart Alerts V3 (11.1) — the pre-evaluation snapshot per symbol, for detecting a thesis-warning-worthy change with NO Human Action transition (`decision-tracking/service.ts`'s new `previousSnapshots`). Optional/absent → zero behavior change (no thesis-warning alerts generated, exactly today's behavior) — every pre-existing caller/test keeps working unchanged. */
  previousSnapshotsBySymbol?: ReadonlyMap<string, DecisionSnapshot>;
  decisionReady: boolean;
  /** Smart Alerts V3 (11.5) — this user's stated alert preferences (`user_settings.alert_preferences`, new keys — see `preferences.ts`). Absent/`null` → every alert passes through exactly as before this phase (opt-out model, never opt-in). */
  preferences?: SmartAlertPreferences | null;
  /** Injectable for tests; defaults to the Supabase-backed repository. */
  repository?: SmartAlertRepository;
}): Promise<RunSmartAlertsResult> {
  const warnings: string[] = [];

  // Smart Alerts V3 (11.1) — a run with zero material transitions can still
  // produce thesis-warning alerts (owned, action unchanged, real
  // deterioration), so the early-return only applies when there's neither.
  const hasThesisWarningCandidates = (params.previousSnapshotsBySymbol?.size ?? 0) > 0;
  if (params.transitions.length === 0 && !hasThesisWarningCandidates) {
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
  const symbolsWithTransition = new Set<string>();
  for (const transition of params.transitions) {
    symbolsWithTransition.add(transition.symbol);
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

  // Smart Alerts V3 (11.1) — "important but not actionable": owned, action
  // UNCHANGED, but real thesis deterioration. Only checked for symbols that
  // did NOT already produce a real transition above (mutually exclusive by
  // construction — `isThesisWarningWorthy` itself also requires an
  // unchanged action, so this is a belt-and-suspenders guard against ever
  // double-alerting the same symbol in one run).
  if (params.previousSnapshotsBySymbol) {
    for (const [symbol, current] of params.snapshotsBySymbol) {
      if (symbolsWithTransition.has(symbol)) continue;
      const previous = params.previousSnapshotsBySymbol.get(symbol);
      if (!previous) continue;
      if (!isThesisWarningWorthy({ owned: current.owned, previous, current })) continue;
      candidates.push(
        buildThesisWarningAlert({
          userId: params.userId,
          symbol,
          current,
          owned: current.owned,
          now: params.now,
        }),
      );
    }
  }

  const afterDeliveryPolicy = applyAlertDeliveryPolicy({
    alerts: candidates,
    recentAlertAtBySymbol: cooldownMap,
    now: params.now,
  });
  // Smart Alerts V3 (11.5) — preferences apply LAST, after cooldown/flood
  // control: a user's own stated preference is a downgrade on top of
  // whatever the deterministic policy already decided, never a replacement
  // for it.
  const finalAlerts = applyAlertPreferenceFilter(afterDeliveryPolicy, params.preferences);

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
