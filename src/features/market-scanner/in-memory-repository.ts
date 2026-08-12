import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * The storage boundary the Market Scanner's service layer is written
 * against — same `signal-engine`/`radar-engine` pattern (interface + a
 * trivial in-process implementation here; `repository.ts` provides the
 * Supabase-backed implementation of the SAME interface). Deliberately
 * carries NO `userId` anywhere — `global_candidates` is genuinely global,
 * shared, GLOBAL TRUTH, computed once per scan and read by every user's
 * personalization pass, never partitioned per user (that would defeat the
 * whole O(global symbols), not O(users x symbols), point of this phase).
 */
export interface MarketScannerRepository {
  listCandidates(): Promise<GlobalCandidateState[]>;
  getCandidate(candidateId: string): Promise<GlobalCandidateState | null>;
  saveCandidate(record: GlobalCandidateState): Promise<void>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

/** In-process `Map`-backed store for deterministic tests. Values are deep-copied on write AND read so no caller can mutate stored state. */
export function createInMemoryMarketScannerRepository(): MarketScannerRepository {
  const candidates = new Map<string, GlobalCandidateState>();
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return {
    async listCandidates() {
      return Array.from(candidates.values())
        .map(clone)
        .sort((a, b) => a.candidateId.localeCompare(b.candidateId));
    },

    async getCandidate(candidateId) {
      const record = candidates.get(candidateId);
      return record ? clone(record) : null;
    },

    async saveCandidate(record) {
      candidates.set(record.candidateId, clone(record));
    },

    async clear() {
      candidates.clear();
    },
  };
}
