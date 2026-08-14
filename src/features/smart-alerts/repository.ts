import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { SmartAlertRepository } from "@/features/smart-alerts/in-memory-repository";
import type { SmartAlert } from "@/features/smart-alerts/types";

/**
 * The production `SmartAlertRepository` (interface in
 * `in-memory-repository.ts`), backed by the EXISTING `notifications` table
 * — see `supabase/migrations/20260814050000_smart_alerts_v2.sql`. Mirrors
 * `radar-notifications/service.ts`'s own write exactly (upsert-ignore on
 * `(user_id, source_event_id)`, the same unique index every notification
 * source already shares).
 */

const MAX_BOUNDED_ROWS = 200;
const UNIQUE_VIOLATION = "23505";

export function createSupabaseSmartAlertRepository(adminClient: SupabaseClient<Database>): SmartAlertRepository {
  return {
    async listRecentAlertTimestampsBySymbol(userId, sinceIso) {
      const result = new Map<string, string>();
      const { data, error } = await adminClient
        .from("notifications")
        .select("symbol, created_at")
        .eq("user_id", userId)
        .eq("type", "smart_alert")
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: false })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`notifications listRecentAlertTimestampsBySymbol failed: ${error.message}`);
      for (const row of data ?? []) {
        if (!row.symbol) continue;
        // Rows arrive newest-first — the first time we see a symbol is
        // already its most recent alert.
        if (!result.has(row.symbol)) result.set(row.symbol, row.created_at);
      }
      return result;
    },

    async writeAlert(userId, alert: SmartAlert) {
      const { data, error } = await adminClient
        .from("notifications")
        .upsert(
          {
            user_id: userId,
            type: "smart_alert",
            title: alert.title,
            message: alert.summary,
            symbol: alert.symbol,
            source_event_id: alert.sourceEventId,
            severity: alert.severity,
            category: alert.category,
          },
          { onConflict: "user_id,source_event_id", ignoreDuplicates: true },
        )
        .select("id");
      if (error) {
        if ((error as { code?: string }).code === UNIQUE_VIOLATION) return { created: false };
        throw new Error(`notifications writeAlert failed: ${error.message}`);
      }
      return { created: (data?.length ?? 0) > 0 };
    },

    async clear() {
      throw new Error("clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.");
    },
  };
}
