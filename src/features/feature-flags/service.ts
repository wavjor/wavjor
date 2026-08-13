import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { evaluateFeatureFlag } from "@/features/feature-flags/evaluator";
import type { FeatureFlagRecord } from "@/features/feature-flags/types";

/**
 * Final Production Wiring Phase — the ONE reusable, DB-backed feature-flag
 * check every caller in this codebase uses (Global Scanner gating,
 * per-user discovery fan-out gating, and any future flag). Same "any
 * trusted, server-constructed client" convention as
 * `personal-relevance/profile-service.ts` — works identically for the
 * cookie-bound web flow and the sessionless background pipeline.
 *
 * Never throws: a missing row, a query failure (e.g. RLS denies an
 * unauthenticated/anon client, a transient outage), or any other read
 * failure all evaluate to `false` — a feature flag failing safe to "off" is
 * always the correct default, never a crash and never a fabricated "on."
 */
export async function isFeatureFlagEnabled(params: {
  key: string;
  userId?: string | null;
  plan?: string | null;
  client: SupabaseClient<Database>;
}): Promise<boolean> {
  try {
    const { data, error } = await params.client
      .from("feature_flags")
      .select("key, is_enabled, rollout_percentage, target_plans, target_user_ids")
      .eq("key", params.key)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const flag: FeatureFlagRecord | null = data
      ? {
          key: data.key,
          isEnabled: data.is_enabled,
          rolloutPercentage: data.rollout_percentage,
          targetPlans: data.target_plans ?? [],
          targetUserIds: data.target_user_ids ?? [],
        }
      : null;

    return evaluateFeatureFlag(flag, { userId: params.userId, plan: params.plan }).enabled;
  } catch (error) {
    console.error(
      `[feature-flags/service] evaluating "${params.key}" failed — defaulting to disabled`,
      error,
    );
    return false;
  }
}
