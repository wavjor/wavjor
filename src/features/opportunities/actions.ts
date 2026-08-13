"use server";

import { resolveSession } from "@/lib/session";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import { USER_DISCOVERY_ROLLOUT_FLAG_KEY } from "@/features/feature-flags/keys";
import {
  getOpportunitiesFeedForUser,
  type OpportunitiesQuery,
} from "@/features/opportunities/service";
import type { OpportunitiesFeedResult } from "@/features/opportunities/types";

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

  return getOpportunitiesFeedForUser(user!.id, query);
}
