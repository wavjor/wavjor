"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { deriveEffectiveRiskProfile } from "@/features/investment-profile/risk";
import {
  saveAssetClassPreferencesSchema,
  saveCapitalContextSchema,
  saveDeployableCapitalSchema,
  saveHorizonAndActivitySchema,
  saveInvestmentGoalSchema,
  saveLossAndProfitPreferencesSchema,
  savePositionSizingSchema,
  saveRiskPreferencesSchema,
} from "@/features/investment-profile/schema";

/**
 * Personal Investment Profile V2 — one action per onboarding/settings step,
 * same shape as every other action in this codebase: `resolveSession()` →
 * validate → upsert `user_settings` → return `{error}` or `{success:true}`,
 * never throw. `risk_profile` (the pre-existing, engine-consumed column) is
 * only ever written FROM `deriveEffectiveRiskProfile` here — a client can
 * never set it directly, only supply the raw stated/behavioral inputs that
 * feed the derivation (Phase 35's "no arbitrary client payload writes").
 */

function revalidateProfilePaths() {
  revalidatePath("/settings/investment-profile");
  revalidatePath("/onboarding");
  revalidatePath("/dashboard");
}

export async function saveInvestmentGoal(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveInvestmentGoalSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      investment_goal: parsed.data.goal,
      investment_goal_secondary: parsed.data.secondaryGoal ?? null,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

export async function savePositionSizingPreferences(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = savePositionSizingSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      max_single_position_weight_percent: parsed.data.maxSinglePositionWeightPercent,
      target_position_count: parsed.data.targetPositionCount,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

export async function saveRiskPreferences(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveRiskPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const {
    statedRiskLabel,
    behavioralRiskReaction,
    portfolioDeclineTolerance,
    concentrationComfort,
  } = parsed.data;
  const { effectiveRiskProfile } = deriveEffectiveRiskProfile({
    statedRiskLabel,
    behavioralRiskReaction,
    portfolioDeclineTolerance,
  });

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      stated_risk_label: statedRiskLabel,
      behavioral_risk_reaction: behavioralRiskReaction,
      portfolio_decline_tolerance: portfolioDeclineTolerance,
      concentration_comfort: concentrationComfort,
      // The one place a derived (never client-supplied) risk value reaches
      // the pre-existing, engine-consumed column.
      risk_profile: effectiveRiskProfile,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

export async function saveHorizonAndActivity(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveHorizonAndActivitySchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      investment_horizon: parsed.data.investmentHorizon,
      activity_style: parsed.data.activityStyle,
      experience_level: parsed.data.experienceLevel,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

export async function saveCapitalContext(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveCapitalContextSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      investable_capital_range: parsed.data.investableCapitalRange,
      monthly_contribution_range: parsed.data.monthlyContributionRange,
      liquidity_need: parsed.data.liquidityNeed,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

/**
 * Cash / Deployable Capital V1 — separate from `saveCapitalContext` above
 * (that one only ever writes privacy-preserving BANDS). This is the one
 * write path for a real numeric figure, and the one place
 * `deployable_capital_updated_at` is stamped — always server-side
 * (`new Date()`), never a client-supplied timestamp, so the staleness
 * policy in `deployable-capital/builder.ts` can't be gamed or desynced.
 */
export async function saveDeployableCapital(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveDeployableCapitalSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      deployable_capital_amount: parsed.data.amount,
      deployable_capital_total_cash: parsed.data.totalCash,
      deployable_capital_reserved_cash: parsed.data.reservedCash,
      deployable_capital_currency: "USD",
      deployable_capital_updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

export async function saveLossAndProfitPreferences(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveLossAndProfitPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      position_loss_tolerance: parsed.data.positionLossTolerance,
      profit_protection_preference: parsed.data.profitProtectionPreference,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

/** Also reused by Settings > Investment Profile's "Markets" section — `investment_interests` is the same column onboarding's (legacy) Investment Interests step writes, now also carrying `excluded_asset_classes`. */
export async function saveAssetClassPreferences(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveAssetClassPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      investment_interests: parsed.data.preferred,
      excluded_asset_classes: parsed.data.excluded,
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}

/** Phase 23/42 — the one write that flips `investment_profile_completed_at`, the signal `completeness.ts` uses to distinguish "user reviewed this" from "still sitting on column defaults." Safe to call more than once (e.g. re-visiting Settings and reviewing again just refreshes the timestamp). */
export async function completeInvestmentProfileReview(): Promise<
  { error: string } | { success: true }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      investment_profile_completed_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) return { error: error.message };

  revalidateProfilePaths();
  return { success: true };
}
