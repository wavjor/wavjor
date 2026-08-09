import type { SignalHistoryEvent, SignalRecord } from "@/features/signal-engine/types";

/**
 * The storage boundary the Signal Engine's service layer is written
 * against — same pattern as `memory-engine/in-memory-repository.ts`: the
 * interface + a trivial in-process implementation live here, and
 * `repository.ts` provides the Supabase-backed implementation of the SAME
 * interface (no decision logic ever imports a concrete implementation).
 *
 * Semantics the interface itself guarantees:
 * - `saveSignalState` upserts the CURRENT state (one row per
 *   user + signalId — the same signal evolves, never duplicates).
 * - `appendHistoryEvents` is APPEND-ONLY: it inserts new events and MUST
 *   reject an eventId that already exists rather than overwrite it —
 *   history is immutable, the locked rule.
 */
export interface SignalRepository {
  getSignalState(userId: string, signalId: string): Promise<SignalRecord | null>;
  listSignalStates(userId: string): Promise<SignalRecord[]>;
  saveSignalState(userId: string, record: SignalRecord): Promise<void>;
  appendHistoryEvents(userId: string, events: SignalHistoryEvent[]): Promise<void>;
  /** In append order (event sequence), the order they occurred. */
  listHistoryEvents(userId: string, signalId: string): Promise<SignalHistoryEvent[]>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

function stateKey(userId: string, signalId: string): string {
  return `${userId}:${signalId}`;
}

/**
 * In-process `Map`-backed store for tests and process-local use. Values
 * are deep-copied on write AND on read so no caller can mutate stored
 * state — in particular, a stored history event is physically unreachable
 * for mutation, matching the immutability the Supabase implementation gets
 * from the database boundary.
 */
export function createInMemorySignalRepository(): SignalRepository {
  const states = new Map<string, SignalRecord>();
  const history = new Map<string, SignalHistoryEvent[]>();

  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return {
    async getSignalState(userId, signalId) {
      const record = states.get(stateKey(userId, signalId));
      return record ? clone(record) : null;
    },

    async listSignalStates(userId) {
      const prefix = `${userId}:`;
      return Array.from(states.entries())
        .filter(([key]) => key.startsWith(prefix))
        .map(([, record]) => clone(record))
        .sort((a, b) => a.signalId.localeCompare(b.signalId));
    },

    async saveSignalState(userId, record) {
      states.set(stateKey(userId, record.signalId), clone(record));
    },

    async appendHistoryEvents(userId, events) {
      for (const event of events) {
        const key = stateKey(userId, event.signalId);
        const existing = history.get(key) ?? [];
        if (existing.some((stored) => stored.eventId === event.eventId)) {
          throw new Error(
            `appendHistoryEvents: event ${event.eventId} already exists — history is append-only and immutable.`,
          );
        }
        existing.push(clone(event));
        history.set(key, existing);
      }
    },

    async listHistoryEvents(userId, signalId) {
      return (history.get(stateKey(userId, signalId)) ?? []).map(clone);
    },

    async clear() {
      states.clear();
      history.clear();
    },
  };
}
