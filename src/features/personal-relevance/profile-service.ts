import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { resolveSession } from "@/lib/session";
import {
  DEFAULT_PERSONAL_RELEVANCE_PROFILE,
  type PersonalRelevanceProfile,
} from "@/features/personal-relevance/types";

/**
 * Market Intelligence V2 Phase 5 — reads the two stated preferences
 * `classifier.ts` needs (`risk_profile`, `investment_horizon`) from
 * `user_settings` (see
 * `supabase/migrations/20260813000000_personal_relevance_profile.sql`).
 * Same "one row per user, upsert lazily" convention as every other
 * `user_settings` column — a user who has never visited a risk-profile
 * settings screen has no row at all, so this ALWAYS degrades to
 * `DEFAULT_PERSONAL_RELEVANCE_PROFILE` (`types.ts`) rather than throwing.
 */

/** Same "any trusted, server-constructed client" convention as `personal-intelligence/sessionless.ts`. */
export type TrustedSupabaseClient = SupabaseClient<Database>;

/**
 * Sessionless core — reads exactly the same way for the cookie-bound web
 * flow and the trusted background pipeline. `userId` is caller-supplied and
 * must already be known-trusted (this function performs no auth/ownership
 * check itself, matching `loadPersonalSummaryInputForUser`'s own contract).
 */
export async function loadPersonalRelevanceProfileForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<PersonalRelevanceProfile> {
  const { data, error } = await client
    .from("user_settings")
    .select("risk_profile, investment_horizon")
    .eq("user_id", userId)
    .maybeSingle();
  if (error)
    throw new Error(`user_settings personal relevance profile query failed: ${error.message}`);
  if (!data) return DEFAULT_PERSONAL_RELEVANCE_PROFILE;

  return {
    riskProfile: data.risk_profile,
    investmentHorizon: data.investment_horizon,
  };
}

/**
 * Session-resolving wrapper, mirroring `getServerPersonalSummaryInput()`'s
 * shape — dev-preview and unauthenticated callers both get the honest
 * default profile (there's no real per-user row to read in either case),
 * never a fabricated strong opinion.
 */
export async function getServerPersonalRelevanceProfile(): Promise<PersonalRelevanceProfile> {
  const { user, supabase } = await resolveSession();
  if (!user) return DEFAULT_PERSONAL_RELEVANCE_PROFILE;
  return loadPersonalRelevanceProfileForUser(user.id, supabase);
}
