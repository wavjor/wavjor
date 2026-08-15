"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { LOCALE_COOKIE_NAME } from "@/i18n/locales";
import { buildUserDataExport } from "@/features/settings/export";
import {
  changePasswordSchema,
  updateLocalePreferenceSchema,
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

/**
 * Internationalization V1 (Phase 12.7) — persists the user's explicit
 * language choice and sets the resolution cookie in the same action, so
 * `src/i18n/request.ts` picks it up on the very next request without a DB
 * round trip. Once a user sets this, it always wins over Accept-Language.
 */
export async function updateLocalePreference(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = updateLocalePreferenceSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    if (!isPreview) return { error: "Not authenticated." };
  } else {
    const { error } = await supabase.from("user_settings").upsert(
      { user_id: user.id, locale: parsed.data.locale },
      { onConflict: "user_id" },
    );
    if (error) {
      return { error: error.message };
    }
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, parsed.data.locale, {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    path: "/",
  });

  revalidatePath("/", "layout");
  return { success: true };
}

/**
 * Settings/Account/User Data V1 (Phase 14) — data portability. Returns the
 * user's own data as a JSON string for client-side download; never accepts
 * a client-supplied user id (same discipline as every other action here).
 * Dev-preview has no real rows to export, so it returns an honest error
 * rather than fabricating a sample file.
 */
export async function exportUserData(): Promise<{ error: string } | { success: true; json: string }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return { error: isPreview ? "Data export isn't available in preview mode." : "Not authenticated." };
  }

  const data = await buildUserDataExport(user.id, supabase);
  return { success: true, json: JSON.stringify(data, null, 2) };
}
