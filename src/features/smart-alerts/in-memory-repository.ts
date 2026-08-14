import type { SmartAlert } from "@/features/smart-alerts/types";

/**
 * The storage boundary `service.ts` is written against — same pattern as
 * every other engine's `in-memory-repository.ts`/`repository.ts` split in
 * this codebase. Backed by the EXISTING `notifications` table (Phase 34 —
 * "reuse existing notification creation path"), never a parallel Smart
 * Alerts table.
 *
 * `writeAlert` mirrors `radar-notifications/service.ts`'s own upsert-ignore
 * write exactly: a duplicate `source_event_id` for this user is a silent
 * no-op, never an overwrite — this alone is what makes Phase 19/27/28's
 * "repeated evaluation never duplicates" guarantee structural rather than
 * something this module has to separately enforce.
 */
export interface SmartAlertRepository {
  /** Phase 31 — the most recent `smart_alert`-type notification's `created_at` per symbol, within `sinceIso`. Used only for cooldown; never a general notification read. */
  listRecentAlertTimestampsBySymbol(userId: string, sinceIso: string): Promise<Map<string, string>>;
  writeAlert(userId: string, alert: SmartAlert): Promise<{ created: boolean }>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

export function createInMemorySmartAlertRepository(): SmartAlertRepository {
  const written = new Map<string, SmartAlert & { userId: string }>(); // keyed by `${userId}:${sourceEventId}`

  return {
    async listRecentAlertTimestampsBySymbol(userId, sinceIso) {
      const result = new Map<string, string>();
      for (const alert of written.values()) {
        if (alert.userId !== userId) continue;
        if (!alert.symbol) continue;
        if (alert.createdAt < sinceIso) continue;
        const existing = result.get(alert.symbol);
        if (!existing || alert.createdAt > existing) result.set(alert.symbol, alert.createdAt);
      }
      return result;
    },

    async writeAlert(userId, alert) {
      const key = `${userId}:${alert.sourceEventId}`;
      if (written.has(key)) return { created: false };
      written.set(key, { ...alert, userId });
      return { created: true };
    },

    async clear() {
      written.clear();
    },
  };
}
