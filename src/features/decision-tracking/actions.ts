"use server";

import { resolveSession } from "@/lib/session";
import {
  EMPTY_DASHBOARD_DECISION_DATA,
  loadDashboardDecisionDataForUser,
  type DashboardDecisionData,
} from "@/features/decision-tracking/dashboard-query";

/**
 * Dashboard Intelligence Consolidation V2 — the one Dashboard-facing entry
 * point into decision-tracking state, mirroring
 * `background-intelligence/actions.ts#getBackgroundIntelligenceAction()`'s
 * own session-resolution discipline exactly. `userId` is always re-derived
 * server-side from the real session — never accepted as a client argument.
 * Dev-preview has no durable `decision_snapshots` rows for its fake user id,
 * so it always returns the honest empty shape rather than querying at all.
 */
export async function getDashboardDecisionDataAction(): Promise<DashboardDecisionData> {
  const { user, isPreview } = await resolveSession();
  if (!user || isPreview) return EMPTY_DASHBOARD_DECISION_DATA;

  return loadDashboardDecisionDataForUser(user.id);
}
