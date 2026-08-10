"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";
import {
  saveInvestmentInterestsSchema,
  savePersonalPreferencesSchema,
} from "@/features/onboarding/schema";

/** Step 2 — full name lives on `profiles` (same column Settings > Profile edits), timezone/currency on `user_settings` (upserted since the row may not exist yet). */
export async function savePersonalPreferences(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = savePersonalPreferencesSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName })
    .eq("id", user.id);
  if (profileError) {
    return { error: profileError.message };
  }

  const { error: settingsError } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      timezone: parsed.data.timezone,
      preferred_currency: parsed.data.preferredCurrency,
    },
    { onConflict: "user_id" },
  );
  if (settingsError) {
    return { error: settingsError.message };
  }

  return { success: true };
}

/** Step 3 — skippable, so `interests` may be an empty array. */
export async function saveInvestmentInterests(
  input: unknown,
): Promise<{ error: string } | { success: true }> {
  const parsed = saveInvestmentInterestsSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("user_settings")
    .upsert(
      { user_id: user.id, investment_interests: parsed.data.interests },
      { onConflict: "user_id" },
    );
  if (error) {
    return { error: error.message };
  }

  return { success: true };
}

/** Step 6 — the one write that unlocks the (app) shell; see middleware.ts and (app)/layout.tsx for the two places that check this flag. */
export async function completeOnboarding(): Promise<{ error: string } | { success: true }> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return isPreview ? { success: true } : { error: "Not authenticated." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ onboarding_complete: true })
    .eq("id", user.id);
  if (error) {
    return { error: error.message };
  }

  // Background User Pipeline Wiring / Runtime Trigger phase — a new user's
  // full context (portfolio setup name, watchlist, interests — everything
  // the earlier onboarding steps wrote) is only complete at this final
  // step, so this is where the initial prepared Signal/Radar state is
  // requested. Fires only after the write above genuinely succeeded; a
  // scheduling failure here can never undo the onboarding completion just
  // committed.
  await triggerUserContextBootstrap({ userId: user.id, reasonCode: "onboarding-complete" });

  revalidatePath("/dashboard");
  return { success: true };
}
