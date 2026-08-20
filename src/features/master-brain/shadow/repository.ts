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
 * No implementation of this interface is ever imported by any live UI page
 * or server action — see `isolation.test.ts`. As of Master Brain Phase 3,
 * `background-orchestration/persistence.ts` DOES construct and inject the
 * Supabase-backed implementation (`supabase-repository.ts`), gated behind
 * `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY` — a background job is not a
 * "live UI/read path" in the sense that test file cares about (see its own
 * updated doc comment for the precise boundary that remains enforced).
 *
 * `save()` is a plain idempotent upsert of CURRENT state — it does not
 * decide materiality itself. A caller that wants an append-only history
 * row must first call `evaluateSetupStateMaterialChange()`
 * (`global/setup-state-material-change.ts`) and, only when `material` is
 * true, call `appendHistoryEvent()` — mirrors the same
 * "repository doesn't judge materiality, the service layer does" split
 * `decision-tracking`/`signal-engine` already use, without sharing any
 * code or type with them.
 *
 * OUT-OF-ORDER / STALE-WRITE PROTECTION (Phase 3 §3.4): `save()` returns
 * whether the write actually applied. A late worker's `SetupState` whose
 * `version.evaluatedAt` is STRICTLY OLDER than what's already stored for
 * that symbol must never overwrite it — `save()` silently no-ops and
 * reports `applied: false` rather than corrupting current state. An EQUAL
 * `evaluatedAt` (a retried evaluation of the exact same tick) is treated as
 * safe/idempotent and DOES apply (`applied: true`) — two evaluations at the
 * literal same instant are, by construction, derived from the same
 * deterministic inputs, so re-applying is harmless, never lossy. A NEWER
 * `evaluatedAt` always applies. This is a per-call, DB-atomic (for the
 * Supabase implementation) or single-threaded (for the in-memory
 * implementation, which is JS-single-threaded by construction — no
 * in-process mutex needed) comparison — never a mutex, since real workers
 * may be distributed across processes.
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

/** `applied: false` means the write was rejected as stale (an older `evaluatedAt` than what's currently stored) — the caller (`shadow/setup-state-shadow-service.ts`) uses this to count stale-write rejections and to skip appending a history event for a write that never actually landed. */
export type ShadowSetupStateSaveResult = { applied: boolean };

export interface ShadowSetupStateRepository {
  getLatest(symbol: string): Promise<ShadowSetupStateRecord | null>;
  listLatestForSymbols(symbols: string[]): Promise<Map<string, ShadowSetupStateRecord>>;
  /** Idempotent, order-safe upsert — see this file's own doc comment for the exact newer/equal/older contract. */
  save(record: ShadowSetupStateRecord): Promise<ShadowSetupStateSaveResult>;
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
