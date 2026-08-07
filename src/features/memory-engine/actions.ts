"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { recordExplicitPreference } from "@/features/memory-engine/integration";

/**
 * Phase 3C Sprint 2 — infrastructure for "Memory Writes: ... User explicitly
 * changes preferences." No settings UI currently manages an investment
 * preference (`features/settings/` only covers profile/security/billing),
 * so nothing calls this yet — it exists so a future preference control can
 * write to Memory without adding a second write path. `key`/`value` are the
 * only client-suppliable fields; everything else (scope, confidence,
 * `writtenBy`) is fixed server-side by `recordExplicitPreference`, matching
 * this codebase's "never trust a client-shaped domain object" discipline.
 */
export async function setExplicitPreferenceAction(
  key: string,
  value: string | number | boolean,
): Promise<{ error: string } | { success: true }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };

  const trimmedKey = key.trim();
  if (trimmedKey.length === 0) {
    return { error: "A preference key is required." };
  }

  const userId = user?.id ?? DEV_PREVIEW_USER.id;

  try {
    await recordExplicitPreference(userId, trimmedKey, value, new Date().toISOString());
    return { success: true };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Couldn't save your preference right now.",
    };
  }
}
