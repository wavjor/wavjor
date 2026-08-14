import "server-only";
import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";

/**
 * Dashboard Intelligence Consolidation V2 Phase 32/33 — the ONE read into
 * decision-tracking state the Dashboard's "Today" composer needs: every
 * current snapshot for the user, plus recent material transitions within a
 * bounded lookback window. Two reads, run in parallel, both against the
 * SAME repository — never per-card, never per-symbol (no N+1).
 *
 * Best-effort by design (never throws): a decision-tracking read failure
 * degrades to `{snapshots: [], recentTransitions: []}`, which the composer
 * treats as "no decision data available yet" — a safe, honest fallback
 * (Phase 34), never a thrown error that would take down the whole
 * Dashboard.
 */

const DEFAULT_LOOKBACK_MS = 48 * 60 * 60 * 1000; // 48h — enough for a real "while you were away" window without loading unbounded history

export type DashboardDecisionData = {
  snapshots: DecisionSnapshot[];
  recentTransitions: DecisionTransition[];
};

export const EMPTY_DASHBOARD_DECISION_DATA: DashboardDecisionData = {
  snapshots: [],
  recentTransitions: [],
};

export async function loadDashboardDecisionDataForUser(
  userId: string,
  nowIso?: string,
): Promise<DashboardDecisionData> {
  try {
    const repository = await getDecisionTrackingRepository();
    const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
    const sinceIso = new Date(nowMs - DEFAULT_LOOKBACK_MS).toISOString();

    const [snapshots, recentTransitions] = await Promise.all([
      repository.listSnapshotsForUser(userId),
      repository.listRecentEvents(userId, { sinceIso }),
    ]);

    return { snapshots, recentTransitions };
  } catch (error) {
    console.error(
      "[decision-tracking/dashboard-query] loading dashboard decision data failed — degrading to empty (safe fallback)",
      error,
    );
    return EMPTY_DASHBOARD_DECISION_DATA;
  }
}
