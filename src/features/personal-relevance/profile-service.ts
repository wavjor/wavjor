import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { resolveSession } from "@/lib/session";
import {
  DEFAULT_PERSONAL_RELEVANCE_PROFILE,
  type InvestmentHorizonPreference,
  type PersonalRelevanceProfile,
  type RiskProfile,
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
 *
 * Final Production Wiring Phase — hardened for the background pipeline,
 * which may run against a deployment where this migration hasn't landed
 * yet (or has just been rolled back): a query failure (missing
 * column/table, transient outage) degrades to the default profile rather
 * than throwing, and a stored value outside the current known union
 * (a legacy/unexpected value the DB CHECK constraint should prevent but
 * this doesn't blindly trust) defaults per-field rather than propagating
 * an unrecognized string downstream. Personalization staying honestly
 * "no stated preference" is always safer than a crash or a fabricated
 * strong opinion.
 */

/** Same "any trusted, server-constructed client" convention as `personal-intelligence/sessionless.ts`. */
export type TrustedSupabaseClient = SupabaseClient<Database>;

const VALID_RISK_PROFILES: ReadonlySet<string> = new Set<RiskProfile>([
  "CONSERVATIVE",
  "BALANCED",
  "AGGRESSIVE",
]);
const VALID_HORIZONS: ReadonlySet<string> = new Set<InvestmentHorizonPreference>([
  "SHORT_TERM",
  "SWING",
  "MEDIUM_TERM",
  "LONG_TERM",
]);

/**
 * Sessionless core — reads exactly the same way for the cookie-bound web
 * flow and the trusted background pipeline. `userId` is caller-supplied and
 * must already be known-trusted (this function performs no auth/ownership
 * check itself, matching `loadPersonalSummaryInputForUser`'s own contract).
 * Never throws — every failure mode (query error, missing row, an
 * unrecognized stored value) resolves to an honest, safe profile.
 */
export async function loadPersonalRelevanceProfileForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<PersonalRelevanceProfile> {
  try {
    const { data, error } = await client
      .from("user_settings")
      .select("risk_profile, investment_horizon")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return DEFAULT_PERSONAL_RELEVANCE_PROFILE;

    return {
      riskProfile: VALID_RISK_PROFILES.has(data.risk_profile)
        ? (data.risk_profile as RiskProfile)
        : DEFAULT_PERSONAL_RELEVANCE_PROFILE.riskProfile,
      investmentHorizon: VALID_HORIZONS.has(data.investment_horizon)
        ? (data.investment_horizon as InvestmentHorizonPreference)
        : DEFAULT_PERSONAL_RELEVANCE_PROFILE.investmentHorizon,
    };
  } catch (error) {
    console.error(
      "[personal-relevance/profile-service] loading risk_profile/investment_horizon failed — defaulting safely (e.g. migration not yet applied)",
      error,
    );
    return DEFAULT_PERSONAL_RELEVANCE_PROFILE;
  }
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
