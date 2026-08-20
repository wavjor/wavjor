import type { SetupState } from "@/features/master-brain/global/types";
import type { BrainStateMode } from "@/features/master-brain/shadow/mode";

/**
 * Master Brain — shadow `SetupState` repository contract (§1.5/§1.15).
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
 */
export type ShadowSetupStateRecord = {
  mode: BrainStateMode;
  state: SetupState;
};

export interface ShadowSetupStateRepository {
  getLatest(symbol: string): Promise<ShadowSetupStateRecord | null>;
  listLatestForSymbols(symbols: string[]): Promise<Map<string, ShadowSetupStateRecord>>;
  save(record: ShadowSetupStateRecord): Promise<void>;
}

export function createInMemoryShadowSetupStateRepository(): ShadowSetupStateRepository {
  const store = new Map<string, ShadowSetupStateRecord>();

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
  };
}
