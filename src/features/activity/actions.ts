"use server";

import { resolveSession } from "@/lib/session";
import { createSupabaseDecisionTrackingRepository } from "@/features/decision-tracking/repository";
import { createSupabaseRadarRepository } from "@/features/radar-engine/repository";
import {
  getRecentActivityForUser,
  getSymbolActivityDetail,
  withCurrentActionNow,
} from "@/features/activity/service";
import type { ActivityPage, ActivityQueryFilter } from "@/features/activity/types";

/**
 * Activity + Decision History V1 — the two entry points client components
 * call into this feature. `userId` is always re-derived server-side from
 * the real session (never client-supplied), same discipline as every other
 * action in this app. Read-only: the same RLS-scoped client serves both the
 * `client`/`adminClient` repository slots since neither repository's write
 * paths are ever reached from here.
 */

/**
 * History/Activity V1 bugfix (Phase 6B) — dev-preview has no real
 * `decision_events`/`radar_history` rows (no real user id to key one on,
 * same reasoning `getDashboardDecisionDataAction()` and every other
 * decision-data action already apply). The literal string `"dev-preview"`
 * is not a valid `uuid`, so passing it into a real Supabase query against a
 * `uuid`-typed `user_id` column throws at the Postgres level rather than
 * simply returning zero rows — this pre-existing bug affected `/activity`
 * too (confirmed by direct reproduction), fixed here at the source rather
 * than worked around per-caller.
 */
const EMPTY_ACTIVITY_PAGE: ActivityPage = { items: [], nextCursor: null };

export async function getRecentActivityAction(
  filter: ActivityQueryFilter = {},
): Promise<ActivityPage | { error: string }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };
  if (isPreview) return EMPTY_ACTIVITY_PAGE;

  const userId = user!.id;
  const decisionTracking = createSupabaseDecisionTrackingRepository({
    client: supabase,
    adminClient: supabase,
  });
  const page = await getRecentActivityForUser(userId, filter, decisionTracking);
  return withCurrentActionNow(page, userId, decisionTracking);
}

export async function getSymbolActivityDetailAction(
  symbol: string,
  filter: Omit<ActivityQueryFilter, "symbol"> = {},
): Promise<ActivityPage | { error: string }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };
  if (isPreview) return EMPTY_ACTIVITY_PAGE;

  const userId = user!.id;
  const decisionTracking = createSupabaseDecisionTrackingRepository({
    client: supabase,
    adminClient: supabase,
  });
  const radar = createSupabaseRadarRepository({ client: supabase, adminClient: supabase });
  const page = await getSymbolActivityDetail(userId, symbol, filter, { decisionTracking, radar });
  return withCurrentActionNow(page, userId, decisionTracking);
}
