"use server";

import { resolveSession } from "@/lib/session";
import {
  getBackgroundIntelligenceForUser,
  shouldAdvanceWatermark,
} from "@/features/background-intelligence/service";
import {
  EMPTY_BACKGROUND_INTELLIGENCE,
  type BackgroundIntelligenceForDashboard,
} from "@/features/background-intelligence/types";

/**
 * The one Dashboard-facing entry point into Background Intelligence.
 * `userId` is always re-derived server-side from the real session — never
 * accepted as a client argument. An unauthenticated, non-preview caller
 * gets the same honest empty shape a brand-new user with no history would
 * see, never an error thrown across the action boundary.
 *
 * Also owns the "since last visit" watermark
 * (`user_settings.background_intelligence_last_seen_at`): read BEFORE the
 * fetch (so `service.ts` can compare against it), advanced to "now" only
 * when `shouldAdvanceWatermark()` says this read was genuinely calm (see
 * its doc comment — a read that surfaced findings never self-acknowledges,
 * since nothing confirms its response actually reached the user's screen).
 * Never advances on a failed/unavailable read, so a transient outage can't
 * silently mark real content as already-seen. Dev-preview has no durable
 * per-user row to write to, so it always reads/writes a null watermark
 * (harmless — preview data is never real background history anyway).
 */
export async function getBackgroundIntelligenceAction(): Promise<BackgroundIntelligenceForDashboard> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) return EMPTY_BACKGROUND_INTELLIGENCE;
  if (isPreview) return EMPTY_BACKGROUND_INTELLIGENCE;

  const { data: settingsRow } = await supabase
    .from("user_settings")
    .select("background_intelligence_last_seen_at")
    .eq("user_id", user.id)
    .maybeSingle();
  const lastSeenWatermark = settingsRow?.background_intelligence_last_seen_at ?? null;

  const result = await getBackgroundIntelligenceForUser(user.id, lastSeenWatermark);

  if (shouldAdvanceWatermark(result)) {
    await supabase
      .from("user_settings")
      .upsert(
        { user_id: user.id, background_intelligence_last_seen_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
  }

  return result;
}
