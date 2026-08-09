import type { RadarHistoryEvent, RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * The storage boundary the Radar Engine's service layer is written against
 * — exactly the `signal-engine`/`memory-engine` pattern: the interface + a
 * trivial in-process implementation live here; `repository.ts` provides the
 * Supabase-backed implementation of the SAME interface, and no decision
 * logic ever imports a concrete implementation.
 *
 * Semantics the interface itself guarantees:
 * - `saveSituation` upserts the CURRENT state (one row per
 *   user + radarSituationId — the same situation evolves, never
 *   duplicates).
 * - `appendHistoryEvents` is APPEND-ONLY: it inserts new events and MUST
 *   reject an eventId that already exists rather than overwrite it —
 *   history is immutable, the locked rule.
 */
export interface RadarRepository {
  getSituation(userId: string, radarSituationId: string): Promise<RadarSituationRecord | null>;
  listSituations(userId: string): Promise<RadarSituationRecord[]>;
  saveSituation(userId: string, record: RadarSituationRecord): Promise<void>;
  appendHistoryEvents(userId: string, events: RadarHistoryEvent[]): Promise<void>;
  /** In append order (event sequence), the order they occurred. */
  listHistoryEvents(userId: string, radarSituationId: string): Promise<RadarHistoryEvent[]>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

function key(userId: string, radarSituationId: string): string {
  return `${userId}:${radarSituationId}`;
}

/**
 * In-process `Map`-backed store for deterministic tests. Values are
 * deep-copied on write AND read so no caller can mutate stored state — a
 * stored history event is physically unreachable for mutation, matching
 * the immutability the Supabase implementation gets from the database
 * boundary.
 */
export function createInMemoryRadarRepository(): RadarRepository {
  const situations = new Map<string, RadarSituationRecord>();
  const history = new Map<string, RadarHistoryEvent[]>();

  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return {
    async getSituation(userId, radarSituationId) {
      const record = situations.get(key(userId, radarSituationId));
      return record ? clone(record) : null;
    },

    async listSituations(userId) {
      const prefix = `${userId}:`;
      return Array.from(situations.entries())
        .filter(([entryKey]) => entryKey.startsWith(prefix))
        .map(([, record]) => clone(record))
        .sort((a, b) => a.radarSituationId.localeCompare(b.radarSituationId));
    },

    async saveSituation(userId, record) {
      situations.set(key(userId, record.radarSituationId), clone(record));
    },

    async appendHistoryEvents(userId, events) {
      for (const event of events) {
        const entryKey = key(userId, event.radarSituationId);
        const existing = history.get(entryKey) ?? [];
        if (existing.some((stored) => stored.eventId === event.eventId)) {
          throw new Error(
            `appendHistoryEvents: event ${event.eventId} already exists — history is append-only and immutable.`,
          );
        }
        existing.push(clone(event));
        history.set(entryKey, existing);
      }
    },

    async listHistoryEvents(userId, radarSituationId) {
      return (history.get(key(userId, radarSituationId)) ?? []).map(clone);
    },

    async clear() {
      situations.clear();
      history.clear();
    },
  };
}
