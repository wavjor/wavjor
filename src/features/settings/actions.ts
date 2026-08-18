"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { LOCALE_COOKIE_NAME, LOCALE_COOKIE_OPTIONS } from "@/i18n/locales";
import { buildUserDataExport } from "@/features/settings/export";
import {
  validateAvatarUpload,
  withCacheBust,
  AVATAR_MIME_EXTENSION,
} from "@/features/settings/avatar";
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
  revalidatePath("/today");
  return { success: true };
}

/**
 * Profile Avatar Upload V1 — Settings/Alerts/Radar/Reliability Master Pass,
 * Part 2. Real personal avatar, not company branding (audited: the only
 * consumers of `profiles.avatar_url` are per-user account surfaces —
 * Settings/Profile and the header account menu — never a shared/tenant
 * concept). Validates real bytes (`validateAvatarUpload` sniffs the actual
 * magic-byte signature, never trusts the `File`'s declared MIME or
 * filename extension alone), writes to a per-user storage path
 * (`avatars/{userId}/avatar.<ext>`, enforced independently by this user's
 * own RLS-scoped `supabase` client — a cross-user path is rejected by
 * Postgres itself, not just application logic), and overwrites in place
 * (`upsert: true`) so re-uploading never accumulates orphaned files.
 */
export async function uploadAvatar(
  formData: FormData,
): Promise<{ error: string } | { success: true; avatarUrl: string }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview
      ? { error: "Avatar upload isn't available in preview mode." }
      : { error: "Not authenticated." };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "No file provided." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validation = validateAvatarUpload({ size: file.size, bytes });
  if (!validation.ok) {
    return { error: validation.error };
  }

  const path = `${user.id}/avatar.${validation.extension}`;
  const { error: uploadError } = await supabase.storage.from("avatars").upload(path, bytes, {
    contentType: validation.mimeType,
    upsert: true,
  });
  if (uploadError) {
    return { error: uploadError.message };
  }

  // Re-uploading in a different format (e.g. replacing a .png with a .jpg)
  // leaves the old-extension object behind at a different path — clean up
  // every OTHER supported extension for this user so exactly one avatar
  // object ever exists per user, never an orphan `storage.objects` row.
  const staleExtensions = Object.values(AVATAR_MIME_EXTENSION).filter(
    (ext) => ext !== validation.extension,
  );
  if (staleExtensions.length > 0) {
    await supabase.storage
      .from("avatars")
      .remove(staleExtensions.map((ext) => `${user.id}/avatar.${ext}`));
  }

  const { data: publicUrlData } = supabase.storage.from("avatars").getPublicUrl(path);
  const avatarUrl = withCacheBust(publicUrlData.publicUrl);

  const { error: dbError } = await supabase
    .from("profiles")
    .update({ avatar_url: avatarUrl })
    .eq("id", user.id);
  if (dbError) {
    return { error: dbError.message };
  }

  revalidatePath("/settings/profile");
  revalidatePath("/today");
  return { success: true, avatarUrl };
}

export async function removeAvatar(): Promise<{ error: string } | { success: true }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  // Best-effort storage cleanup across every supported extension — the DB
  // write (the source of truth for "does this user have an avatar") always
  // proceeds regardless of whether a stray storage object existed to remove.
  await supabase.storage
    .from("avatars")
    .remove(Object.values(AVATAR_MIME_EXTENSION).map((ext) => `${user.id}/avatar.${ext}`));

  const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", user.id);
  if (error) {
    return { error: error.message };
  }

  revalidatePath("/settings/profile");
  revalidatePath("/today");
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
  revalidatePath("/today");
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
    const { error } = await supabase
      .from("user_settings")
      .upsert({ user_id: user.id, locale: parsed.data.locale }, { onConflict: "user_id" });
    if (error) {
      return { error: error.message };
    }
  }

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE_NAME, parsed.data.locale, LOCALE_COOKIE_OPTIONS);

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
export async function exportUserData(): Promise<
  { error: string } | { success: true; json: string }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return {
      error: isPreview ? "Data export isn't available in preview mode." : "Not authenticated.",
    };
  }

  const data = await buildUserDataExport(user.id, supabase);
  return { success: true, json: JSON.stringify(data, null, 2) };
}
