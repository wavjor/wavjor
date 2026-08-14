import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SmartAlertRepository } from "@/features/smart-alerts/in-memory-repository";
import { createSupabaseSmartAlertRepository } from "@/features/smart-alerts/repository";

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
