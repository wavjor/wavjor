import type { SetupState } from "@/features/master-brain/global/types";
import type { BrainStateMode } from "@/features/master-brain/shadow/mode";

/**
 * Master Brain — shadow `SetupState` repository contract (§1.5/§1.15,
 * extended Phase 2 §2.6/§2.7).
 *
 * Structurally isolated from `decision-tracking`'s repository: different
 * interface, different key shape (symbol-only, no `userId` — this is
 * global state), no shared base type. A caller cannot pass this
 * repository where a `DecisionTrackingRepository` is expected, or vice
 * versa — there is no common supertype to widen through.
 *
 * No implementation of this interface is ever imported by any page,
 * server action, or `background-orchestration` job in this phase — see
 * `isolation.test.ts`.
 *
 * `save()` is a plain idempotent upsert of CURRENT state — it does not
 * decide materiality itself. A caller that wants an append-only history
 * row must first call `evaluateSetupStateMaterialChange()`
 * (`global/setup-state-material-change.ts`) and, only when `material` is
 * true, call `appendHistoryEvent()` — mirrors the same
 * "repository doesn't judge materiality, the service layer does" split
 * `decision-tracking`/`signal-engine` already use, without sharing any
 * code or type with them.
 */
export type ShadowSetupStateRecord = {
  mode: BrainStateMode;
  state: SetupState;
};

export type ShadowSetupStateHistoryEvent = {
  eventId: string;
  symbol: string;
  mode: BrainStateMode;
  previousStateHash: string | null;
  newStateHash: string;
  reasonCodes: string[];
  occurredAt: string;
};

export interface ShadowSetupStateRepository {
  getLatest(symbol: string): Promise<ShadowSetupStateRecord | null>;
  listLatestForSymbols(symbols: string[]): Promise<Map<string, ShadowSetupStateRecord>>;
  /** Idempotent upsert — saving the same symbol twice replaces, never duplicates. */
  save(record: ShadowSetupStateRecord): Promise<void>;
  /** Idempotent by `eventId` — a retried append is a silent no-op, mirroring `decision-tracking`/`signal-engine`'s own append-only discipline (without sharing their code). */
  appendHistoryEvent(event: ShadowSetupStateHistoryEvent): Promise<void>;
  listHistoryForSymbol(symbol: string): Promise<ShadowSetupStateHistoryEvent[]>;
}

export function createInMemoryShadowSetupStateRepository(): ShadowSetupStateRepository {
  const store = new Map<string, ShadowSetupStateRecord>();
  const history = new Map<string, ShadowSetupStateHistoryEvent>();

  return {
    async getLatest(symbol) {
      return store.get(symbol) ?? null;
    },
    async listLatestForSymbols(symbols) {
      const result = new Map<string, ShadowSetupStateRecord>();
      for (const symbol of symbols) {
        const record = store.get(symbol);
        if (record) result.set(symbol, record);
      }
      return result;
    },
    async save(record) {
      store.set(record.state.symbol, record);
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
