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

export async function getRecentActivityAction(
  filter: ActivityQueryFilter = {},
): Promise<ActivityPage | { error: string }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };
  const userId = isPreview ? "dev-preview" : user!.id;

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
  const userId = isPreview ? "dev-preview" : user!.id;

  const decisionTracking = createSupabaseDecisionTrackingRepository({
    client: supabase,
    adminClient: supabase,
  });
  const radar = createSupabaseRadarRepository({ client: supabase, adminClient: supabase });
  const page = await getSymbolActivityDetail(userId, symbol, filter, { decisionTracking, radar });
  return withCurrentActionNow(page, userId, decisionTracking);
}
