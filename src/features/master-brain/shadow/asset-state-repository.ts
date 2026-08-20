import type { AssetState } from "@/features/master-brain/global/types";
import type { BrainStateMode } from "@/features/master-brain/shadow/mode";

/**
 * Master Brain Phase 5 — shadow `AssetState` repository contract, mirroring
 * `shadow/repository.ts`'s (SetupState's) exact shape and out-of-order/
 * stale-write discipline — same per-symbol key, same
 * newer-applies/equal-applies/older-rejected `save()` semantics, same
 * idempotent-by-`eventId` `appendHistoryEvent()`. Structurally isolated
 * from every other shadow repository (`ShadowSetupStateRepository`,
 * MarketState's own): different interface, no shared base type, so a
 * caller cannot pass this repository where another is expected.
 *
 * No implementation of this interface is imported by any live UI page,
 * server action, or production orchestration path this phase (§5.23/§5.24
 * — shadow persistence is built and tested, activation is a separate
 * future decision, mirroring the SetupState/MarketState Phase 2 → Phase 3 /
 * Phase 4 → Phase 4.1 precedent).
 */
export type ShadowAssetStateRecord = {
  mode: BrainStateMode;
  state: AssetState;
};

export type ShadowAssetStateHistoryEvent = {
  eventId: string;
  symbol: string;
  mode: BrainStateMode;
  previousStateHash: string | null;
  newStateHash: string;
  reasonCodes: string[];
  occurredAt: string;
};

/** `applied: false` means the write was rejected as stale (an older `evaluatedAt` than what's currently stored) — mirrors `ShadowSetupStateSaveResult`'s own contract exactly. */
export type ShadowAssetStateSaveResult = { applied: boolean };

export interface ShadowAssetStateRepository {
  getLatest(symbol: string): Promise<ShadowAssetStateRecord | null>;
  listLatestForSymbols(symbols: string[]): Promise<Map<string, ShadowAssetStateRecord>>;
  /** Idempotent, order-safe upsert — see this file's own doc comment for the exact newer/equal/older contract. */
  save(record: ShadowAssetStateRecord): Promise<ShadowAssetStateSaveResult>;
  /** Idempotent by `eventId` — a retried append is a silent no-op. */
  appendHistoryEvent(event: ShadowAssetStateHistoryEvent): Promise<void>;
  listHistoryForSymbol(symbol: string): Promise<ShadowAssetStateHistoryEvent[]>;
}

export function createInMemoryShadowAssetStateRepository(): ShadowAssetStateRepository {
  const store = new Map<string, ShadowAssetStateRecord>();
  const history = new Map<string, ShadowAssetStateHistoryEvent>();

  return {
    async getLatest(symbol) {
      return store.get(symbol) ?? null;
    },
    async listLatestForSymbols(symbols) {
      const result = new Map<string, ShadowAssetStateRecord>();
      for (const symbol of symbols) {
        const record = store.get(symbol);
        if (record) result.set(symbol, record);
      }
      return result;
    },
    async save(record) {
      const existing = store.get(record.state.symbol);
      if (existing && existing.state.version.evaluatedAt > record.state.version.evaluatedAt) {
        return { applied: false }; // strictly older than what's already stored — rejected
      }
      store.set(record.state.symbol, record);
      return { applied: true };
    },
    async appendHistoryEvent(event) {
      if (history.has(event.eventId)) return; // idempotent retry — silent no-op
      history.set(event.eventId, event);
    },
    async listHistoryForSymbol(symbol) {
      return Array.from(history.values())
        .filter((event) => event.symbol === symbol)
        .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    },
  };
}
