import type { MarketState } from "@/features/master-brain/global/types";
import type { BrainStateMode } from "@/features/master-brain/shadow/mode";

/**
 * Master Brain Phase 4 — shadow `MarketState` repository contract, mirroring
 * `shadow/repository.ts`'s `ShadowSetupStateRepository` exactly (same
 * out-of-order/idempotent-history discipline), with one structural
 * difference: `MarketState` is a GLOBAL SINGLETON (one row total, not one
 * per symbol), so this interface has no `symbol`/`listLatestForSymbols`
 * shape at all — `getLatest()`/`save()` always operate on the one current
 * global reading.
 *
 * `save()` is a plain idempotent upsert of CURRENT state — materiality is
 * decided by the caller (`market-state-shadow-service.ts`, calling
 * `evaluateMarketStateMaterialChange()`), exactly mirroring the SetupState
 * split.
 */
export type ShadowMarketStateRecord = {
  mode: BrainStateMode;
  state: MarketState;
};

export type ShadowMarketStateHistoryEvent = {
  eventId: string;
  marketId: string;
  mode: BrainStateMode;
  previousStateHash: string | null;
  newStateHash: string;
  reasonCodes: string[];
  occurredAt: string;
};

/** `applied: false` means the write was rejected as stale (an older `evaluatedAt` than what's currently stored) — mirrors `ShadowSetupStateSaveResult` exactly. */
export type ShadowMarketStateSaveResult = { applied: boolean };

export interface ShadowMarketStateRepository {
  getLatest(): Promise<ShadowMarketStateRecord | null>;
  /** Idempotent, order-safe upsert of the one global row — same newer/equal/older contract as `ShadowSetupStateRepository.save()`. */
  save(record: ShadowMarketStateRecord): Promise<ShadowMarketStateSaveResult>;
  /** Idempotent by `eventId` — a retried append is a silent no-op. */
  appendHistoryEvent(event: ShadowMarketStateHistoryEvent): Promise<void>;
  listHistory(): Promise<ShadowMarketStateHistoryEvent[]>;
}

export function createInMemoryShadowMarketStateRepository(): ShadowMarketStateRepository {
  let current: ShadowMarketStateRecord | null = null;
  const history = new Map<string, ShadowMarketStateHistoryEvent>();

  return {
    async getLatest() {
      return current;
    },
    async save(record) {
      if (current && current.state.version.evaluatedAt > record.state.version.evaluatedAt) {
        return { applied: false }; // strictly older than what's already stored — rejected
      }
      current = record;
      return { applied: true };
    },
    async appendHistoryEvent(event) {
      if (history.has(event.eventId)) return; // idempotent retry — silent no-op
      history.set(event.eventId, event);
    },
    async listHistory() {
      return Array.from(history.values()).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    },
  };
}
