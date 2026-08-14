import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SmartAlertRepository } from "@/features/smart-alerts/in-memory-repository";
import { createSupabaseSmartAlertRepository } from "@/features/smart-alerts/repository";
import type { SmartAlertPreferences } from "@/features/smart-alerts/preferences";

/**
 * Smart Alerts V2 persistence entry point — service-role only (this always
 * runs from the sessionless background pipeline, mirrors
 * `radar-notifications/service.ts`'s `createServiceRoleWriteRadarNotification`
 * exactly: a `SmartAlert` is always server-computed, never client-supplied).
 *
 * NOTE: the backing migration (`20260814050000_smart_alerts_v2.sql`) exists
 * locally and has deliberately NOT been applied to the shared Supabase
 * project — until it is, every repository method fails at query time and
 * `service.ts`'s own try/catch degrades the run to non-persisted (never a
 * thrown error, never fabricated state).
 */
export function getSmartAlertRepository(): SmartAlertRepository {
  const adminClient = createAdminClient();
  return createSupabaseSmartAlertRepository(adminClient);
}

/**
 * Smart Alerts V3 (11.5) — reads this user's stated preferences from the
 * SAME `user_settings.alert_preferences` JSON column
 * `background-intelligence/notification-store.ts`'s `isAiSignalAlertsEnabled`
 * already reads (a different, legacy key) — no new column, no migration.
 * Best-effort: a read failure or missing row degrades to `null` (every
 * alert passes through unchanged — the honest, pre-existing default), never
 * a thrown error blocking the run.
 */
export async function loadSmartAlertPreferencesForUser(userId: string): Promise<SmartAlertPreferences | null> {
  try {
    const adminClient = createAdminClient();
    const { data, error } = await adminClient
      .from("user_settings")
      .select("alert_preferences")
      .eq("user_id", userId)
      .maybeSingle();
    if (error || !data?.alert_preferences) return null;
    const raw = data.alert_preferences as Record<string, unknown>;
    const preferences: SmartAlertPreferences = {};
    for (const key of ["CRITICAL_ONLY", "POSITION_CHANGES", "OPPORTUNITY_CHANGES", "THESIS_CHANGES", "ACTIVITY_ONLY_VISIBLE"] as const) {
      if (typeof raw[key] === "boolean") preferences[key] = raw[key] as boolean;
    }
    return preferences;
  } catch (error) {
    console.error(
      "[smart-alerts/persistence] loading alert preferences failed — defaulting to no preference (every alert passes through unchanged)",
      error,
    );
    return null;
  }
}
