"use server";

import { resolveSession } from "@/lib/session";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import { USER_DISCOVERY_ROLLOUT_FLAG_KEY } from "@/features/feature-flags/keys";
import {
  getOpportunitiesFeedForUser,
  type OpportunitiesQuery,
} from "@/features/opportunities/service";
import type { OpportunitiesFeedResult } from "@/features/opportunities/types";
import { loadHumanActionWiringContext, type HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import { getLatestDecisionSnapshotsForUser } from "@/features/decision-tracking/snapshot-query";

/** Action-First UX V1 — isolated from `getOpportunitiesFeedForUser`'s own try/catch so a Human Action wiring failure degrades individual cards to technical guidance only, never the whole feed to `UNAVAILABLE` (Phase 38). */
async function loadHumanActionContextSafely(
  userId: string,
  supabase: Parameters<typeof loadHumanActionWiringContext>[1],
): Promise<HumanActionWiringContext | undefined> {
  try {
    return await loadHumanActionWiringContext(userId, supabase);
  } catch (error) {
    console.error("[opportunities/actions] Human Action context load failed — falling back to technical guidance only", error);
    return undefined;
  }
}

/**
 * The one entry point into the Opportunities feed. `userId` is always
 * re-derived server-side from the real session — never accepted as a
 * client argument (same discipline as every other action in this app).
 *
 * Rollout gate: `market_intelligence_v2_discovery` is evaluated HERE, per
 * request, before `service.ts` ever runs — an ineligible user gets
 * `{ status: "NOT_ELIGIBLE" }` and nothing else, never a partially-redacted
 * feed. Dev-preview has no real per-user rollout row to check against, so
 * it is treated as eligible (harmless: dev-preview never reaches this
 * action in production, same boundary every other Dashboard action uses).
 */
export async function getOpportunitiesFeedAction(
  query: OpportunitiesQuery = {},
): Promise<OpportunitiesFeedResult> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user && !isPreview) return { status: "NOT_ELIGIBLE" };
  if (isPreview) return getOpportunitiesFeedForUser("dev-preview", query);

  const eligible = await isFeatureFlagEnabled({
    key: USER_DISCOVERY_ROLLOUT_FLAG_KEY,
    userId: user!.id,
    client: supabase,
  });
  if (!eligible) return { status: "NOT_ELIGIBLE" };

  const [humanActionContext, snapshotsBySymbol] = await Promise.all([
    loadHumanActionContextSafely(user!.id, supabase),
    getLatestDecisionSnapshotsForUser(user!.id),
  ]);
  return getOpportunitiesFeedForUser(user!.id, query, undefined, humanActionContext, snapshotsBySymbol);
}
