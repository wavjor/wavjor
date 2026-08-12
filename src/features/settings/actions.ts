"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import {
  changePasswordSchema,
  updateProfileSchema,
  updateRiskProfileSchema,
  updateSecurityPreferencesSchema,
} from "@/features/settings/schema";

export async function updateProfile(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName })
    .eq("id", user.id);
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/settings/profile");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function changePassword(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
  if (error) {
    return { error: error.message };
  }

  return { success: true };
}

export async function updateSecurityPreferences(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateSecurityPreferencesSchema.safeParse(input);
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
      two_factor_enabled: parsed.data.twoFactorEnabled,
      email_alerts_ai: parsed.data.emailAlertsAi,
      alert_preferences: parsed.data.alertPreferences,
    },
    { onConflict: "user_id" },
  );
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/settings/security");
  return { success: true };
}

/** Market Intelligence V2 Phase 5 — persists the two stated preferences `src/features/personal-relevance` reads (never a client-supplied relevance/risk-alignment result, only the raw preference). */
export async function updateRiskProfile(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateRiskProfileSchema.safeParse(input);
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
      risk_profile: parsed.data.riskProfile,
      investment_horizon: parsed.data.investmentHorizon,
    },
    { onConflict: "user_id" },
  );
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/settings");
  revalidatePath("/dashboard");
  return { success: true };
}
