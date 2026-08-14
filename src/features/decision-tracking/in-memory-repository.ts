import type { DecisionEventSeverity, DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";

/**
 * The storage boundary `service.ts` is written against — same pattern as
 * `radar-engine/in-memory-repository.ts`: the interface + a trivial
 * in-process implementation live here; `repository.ts` provides the
 * Supabase-backed implementation of the SAME interface.
 *
 * Semantics the interface itself guarantees (both implementations MUST
 * honor these identically — tests run against this in-memory one, but the
 * contract is what production relies on):
 * - `saveSnapshot` is an OUT-OF-ORDER-SAFE upsert (Phase 38): a snapshot
 *   whose `version` is not strictly greater than the currently stored one
 *   is silently ignored — a late-arriving stale evaluation can never
 *   overwrite a newer one.
 * - `appendEvent` is APPEND-ONLY AND IDEMPOTENT (Phase 39): inserting an
 *   `eventId` that already exists is a silent no-op, never a throw and
 *   never a duplicate row — a retried evaluation is safe by construction.
 */
export interface DecisionTrackingRepository {
  getLatestSnapshot(userId: string, symbol: string): Promise<DecisionSnapshot | null>;
  /** Batched (Phase 53 — no N+1): one call for every symbol a pipeline run touches. */
  listLatestSnapshots(userId: string, symbols: string[]): Promise<Map<string, DecisionSnapshot>>;
  /** Dashboard Intelligence Consolidation V2 — every current snapshot for a user, regardless of symbol, bounded the same way `radar-engine`'s `listSituations` is. The Dashboard "Today" composer's one entry point into current decision state. */
  listSnapshotsForUser(userId: string): Promise<DecisionSnapshot[]>;
  saveSnapshot(userId: string, snapshot: DecisionSnapshot): Promise<void>;
  appendEvent(userId: string, event: DecisionTransition): Promise<void>;
  listRecentEvents(
    userId: string,
    filter: { symbol?: string; sinceIso?: string; minSeverity?: DecisionEventSeverity },
  ): Promise<DecisionTransition[]>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

const SEVERITY_RANK: Record<DecisionEventSeverity, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };

function key(userId: string, symbol: string): string {
  return `${userId}:${symbol}`;
}

export function createInMemoryDecisionTrackingRepository(): DecisionTrackingRepository {
  const snapshots = new Map<string, DecisionSnapshot>();
  const events = new Map<string, DecisionTransition>();

  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return {
    async getLatestSnapshot(userId, symbol) {
      const record = snapshots.get(key(userId, symbol));
      return record ? clone(record) : null;
    },

    async listLatestSnapshots(userId, symbols) {
      const result = new Map<string, DecisionSnapshot>();
      for (const symbol of symbols) {
        const record = snapshots.get(key(userId, symbol));
        if (record) result.set(symbol, clone(record));
      }
      return result;
    },

    async listSnapshotsForUser(userId) {
      const prefix = `${userId}:`;
      return Array.from(snapshots.entries())
        .filter(([entryKey]) => entryKey.startsWith(prefix))
        .map(([, record]) => clone(record))
        .sort((a, b) => a.symbol.localeCompare(b.symbol));
    },

    async saveSnapshot(userId, snapshot) {
      const entryKey = key(userId, snapshot.symbol);
      const existing = snapshots.get(entryKey);
      if (existing && existing.version >= snapshot.version) return; // out-of-order — ignore
      snapshots.set(entryKey, clone(snapshot));
    },

    async appendEvent(userId, event) {
      const entryKey = `${userId}:${event.eventId}`;
      if (events.has(entryKey)) return; // idempotent retry — silent no-op
      events.set(entryKey, clone(event));
    },

    async listRecentEvents(userId, filter) {
      const minRank = filter.minSeverity ? SEVERITY_RANK[filter.minSeverity] : 0;
      return Array.from(events.entries())
        .filter(([entryKey]) => entryKey.startsWith(`${userId}:`))
        .map(([, event]) => event)
        .filter((event) => (filter.symbol ? event.symbol === filter.symbol : true))
        .filter((event) => (filter.sinceIso ? event.occurredAt >= filter.sinceIso : true))
        .filter((event) => SEVERITY_RANK[event.severity] >= minRank)
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
        .map(clone);
    },

    async clear() {
      snapshots.clear();
      events.clear();
    },
  };
}
