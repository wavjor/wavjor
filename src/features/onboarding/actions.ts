"use server";

import { revalidatePath } from "next/cache";
import { resolveSession } from "@/lib/session";
import { triggerUserContextBootstrap } from "@/features/background-orchestration/service";

/** Step 5 of 5 — the one write that unlocks the (app) shell; see middleware.ts and (app)/layout.tsx for the two places that check this flag. */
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

  revalidatePath("/today");
  return { success: true };
}
