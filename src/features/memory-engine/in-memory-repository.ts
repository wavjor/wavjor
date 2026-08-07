import type {
  MemoryAccessLogEntry,
  MemoryConfidence,
  MemoryConflict,
  MemoryPayload,
  MemoryRecord,
  MemoryScope,
  MemoryStatus,
} from "@/features/memory-engine/types";
import { scopeEquals } from "@/features/memory-engine/types";

/**
 * The storage boundary `orchestrator.ts` and every policy module are
 * written against. Phase 3A shipped exactly one implementation
 * (`createInMemoryMemoryRepository` below); Phase 3B adds a Supabase-backed
 * implementation of this same interface (`repository.ts`) — no policy or
 * orchestrator *decision logic* changes, since none of them import the
 * in-memory implementation directly.
 *
 * Every method is `Promise`-returning — a real, network-backed repository
 * cannot be synchronous in JavaScript, so this had to become async for
 * `repository.ts` to exist at all. `createInMemoryMemoryRepository` below
 * resolves immediately; nothing about its actual (synchronous) behavior
 * changed, only its call shape.
 */
export interface MemoryRepository {
  findBySubjectKey(scope: MemoryScope, subjectKey: string): Promise<MemoryRecord[]>;
  findByScope(scope: MemoryScope): Promise<MemoryRecord[]>;
  findConflictsByScope(scope: MemoryScope): Promise<MemoryConflict[]>;
  insert(record: MemoryRecord): Promise<void>;
  updateStatus(id: string, status: MemoryStatus): Promise<void>;
  reinforce(
    id: string,
    confidence: MemoryConfidence,
    lastObservedAt: string,
    updatedPayload?: MemoryPayload,
  ): Promise<void>;
  insertConflict(conflict: MemoryConflict): Promise<void>;
  getById(id: string): Promise<MemoryRecord | null>;
  /**
   * Best-effort audit write. Must never throw/reject — a repository whose
   * logging is broken must still perform the memory operation it's
   * describing. `createInMemoryMemoryRepository` below is a true no-op
   * (nothing to audit for a process-local test store); `repository.ts`
   * writes to `memory_access_log` and swallows its own failures.
   */
  logAccess(entry: MemoryAccessLogEntry): Promise<void>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

/**
 * A single in-process `Map`-backed store — same shape/discipline as
 * `research-engine/cache.ts`'s Phase 2A cache: no persistence, no
 * cross-process sharing, gone on restart. That is the entire point of
 * Phase 3A: prove the policies are correct against a trivial, fully
 * inspectable backing store, with Phase 3B's Supabase/RLS-backed
 * implementation sitting behind this exact interface.
 */
export function createInMemoryMemoryRepository(): MemoryRepository {
  const records = new Map<string, MemoryRecord>();
  const conflicts = new Map<string, MemoryConflict>();

  return {
    async findBySubjectKey(scope, subjectKey) {
      return Array.from(records.values()).filter(
        (record) => scopeEquals(record.scope, scope) && record.subjectKey === subjectKey,
      );
    },

    async findByScope(scope) {
      return Array.from(records.values()).filter((record) => scopeEquals(record.scope, scope));
    },

    async findConflictsByScope(scope) {
      const scopedIds = new Set(
        Array.from(records.values())
          .filter((record) => scopeEquals(record.scope, scope))
          .map((record) => record.id),
      );
      return Array.from(conflicts.values()).filter(
        (conflict) => scopedIds.has(conflict.recordIds[0]) || scopedIds.has(conflict.recordIds[1]),
      );
    },

    async insert(record) {
      records.set(record.id, record);
    },

    async updateStatus(id, status) {
      const existing = records.get(id);
      if (!existing) return;
      records.set(id, { ...existing, status });
    },

    async reinforce(id, confidence, lastObservedAt, updatedPayload) {
      const existing = records.get(id);
      if (!existing) return;
      records.set(id, {
        ...existing,
        confidence,
        lastObservedAt,
        payload: updatedPayload ?? existing.payload,
      });
    },

    async insertConflict(conflict) {
      conflicts.set(conflict.id, conflict);
    },

    async getById(id) {
      return records.get(id) ?? null;
    },

    async logAccess() {
      // No-op: a process-local test store has nothing worth auditing.
    },

    async clear() {
      records.clear();
      conflicts.clear();
    },
  };
}
