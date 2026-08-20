import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { SetupState } from "@/features/master-brain/global/types";
import type {
  ShadowSetupStateHistoryEvent,
  ShadowSetupStateRecord,
  ShadowSetupStateRepository,
  ShadowSetupStateSaveResult,
} from "@/features/master-brain/shadow/repository";

/**
 * Master Brain Phase 3 §3.3 — the production `ShadowSetupStateRepository`,
 * backed by `master_brain_shadow_setup_state` /
 * `master_brain_shadow_setup_state_history` (see
 * `supabase/migrations/20260820000000_master_brain_shadow_setup_state.sql`).
 * Same discipline as every other Supabase-backed repository in this
 * codebase (`decision-tracking/repository.ts`, `market-scanner/
 * repository.ts`):
 * - server-only; the only master-brain module importing supabase-js.
 * - never constructs its own clients — fully testable against a stub.
 * - `payload` is the authoritative verbatim `SetupState`; the extra columns
 *   exist only for indexed lookup, never used to reconstruct one.
 * - writes use the SERVICE-ROLE client only — both tables are genuinely
 *   global (no `user_id`, no per-row owner), and the migration grants no
 *   client insert/update/delete policy at all, mirroring `global_candidates`.
 * - does NOT duplicate the in-memory repository's domain logic — it
 *   implements the exact same `ShadowSetupStateRepository` interface
 *   (`repository.ts`), just backed by real persistence instead of a `Map`.
 *
 * OUT-OF-ORDER / STALE-WRITE PROTECTION (§3.4, race-fixed in Phase 3.1) —
 * `save()` calls the `upsert_master_brain_shadow_setup_state` Postgres
 * function (`supabase/migrations/20260820010000_master_brain_shadow_atomic_upsert.sql`),
 * a single atomic `INSERT ... ON CONFLICT (symbol) DO UPDATE ... WHERE
 * evaluated_at <= excluded.evaluated_at` statement. "no row yet" / "existing
 * older-or-equal" / "existing strictly newer" are all resolved inside that
 * one statement — there is no separate check-then-act step left to race.
 * Phase 3's original two-step conditional-UPDATE/INSERT-fallback (mirroring
 * `decision-tracking/repository.ts`'s pattern) had a narrow but genuine gap:
 * two concurrent writers who both observed zero existing rows for the same
 * symbol (the symbol's very first write) would race on the plain INSERT
 * fallback, and whichever committed second was rejected by the primary-key
 * constraint regardless of which `evaluatedAt` was actually newer. The RPC
 * closes that gap — Postgres resolves the conflict/lock atomically inside
 * the single statement, safe across truly concurrent distributed workers,
 * still with no in-process mutex anywhere.
 */

const UNIQUE_VIOLATION = "23505";

/** Bounds every multi-row read — same hard-ceiling discipline as every other engine repository in this codebase. */
const MAX_BOUNDED_ROWS = 500;

function toRecord(row: { payload: unknown }): ShadowSetupStateRecord {
  const state = row.payload as SetupState;
  return { mode: "SHADOW", state };
}

function stateColumns(state: SetupState) {
  return {
    symbol: state.symbol,
    mode: "SHADOW" as const,
    direction: state.direction,
    strength_score: state.strengthScore,
    strength_band: state.strengthBand,
    time_horizon: state.timeHorizon,
    state_hash: state.stateHash,
    payload: state,
    evaluated_at: state.version.evaluatedAt,
  };
}

export type SupabaseShadowSetupStateRepositoryClients = {
  /** Any trusted, server-constructed client — both tables grant `select` to `authenticated`. */
  client: SupabaseClient<Database>;
  /** Service-role client — every write; neither table grants a client insert/update/delete policy. */
  adminClient: SupabaseClient<Database>;
};

export function createSupabaseShadowSetupStateRepository(
  clients: SupabaseShadowSetupStateRepositoryClients,
): ShadowSetupStateRepository {
  const { client, adminClient } = clients;

  return {
    async getLatest(symbol) {
      const { data, error } = await client
        .from("master_brain_shadow_setup_state")
        .select("payload")
        .eq("symbol", symbol)
        .maybeSingle();
      if (error) {
        throw new Error(`master_brain_shadow_setup_state getLatest failed: ${error.message}`);
      }
      return data ? toRecord(data) : null;
    },

    async listLatestForSymbols(symbols) {
      const result = new Map<string, ShadowSetupStateRecord>();
      if (symbols.length === 0) return result;
      const { data, error } = await client
        .from("master_brain_shadow_setup_state")
        .select("symbol, payload")
        .in("symbol", symbols)
        .limit(MAX_BOUNDED_ROWS);
      if (error) {
        throw new Error(
          `master_brain_shadow_setup_state listLatestForSymbols failed: ${error.message}`,
        );
      }
      for (const row of data ?? []) {
        result.set(row.symbol, toRecord(row));
      }
      return result;
    },

    async save(record): Promise<ShadowSetupStateSaveResult> {
      const columns = stateColumns(record.state);

      const { data: applied, error } = await adminClient.rpc(
        "upsert_master_brain_shadow_setup_state",
        {
          p_symbol: columns.symbol,
          p_mode: columns.mode,
          p_direction: columns.direction,
          p_strength_score: columns.strength_score,
          p_strength_band: columns.strength_band,
          p_time_horizon: columns.time_horizon,
          p_state_hash: columns.state_hash,
          p_payload: columns.payload,
          p_evaluated_at: columns.evaluated_at,
        },
      );
      if (error) {
        throw new Error(`master_brain_shadow_setup_state save (rpc) failed: ${error.message}`);
      }
      return { applied: Boolean(applied) };
    },

    async appendHistoryEvent(event: ShadowSetupStateHistoryEvent) {
      const { error } = await adminClient.from("master_brain_shadow_setup_state_history").insert({
        event_id: event.eventId,
        symbol: event.symbol,
        mode: "SHADOW",
        previous_state_hash: event.previousStateHash,
        new_state_hash: event.newStateHash,
        reason_codes: event.reasonCodes,
        payload: event,
        occurred_at: event.occurredAt,
      });
      if (error) {
        if (error.code === UNIQUE_VIOLATION) return; // idempotent retry — silent no-op
        throw new Error(
          `master_brain_shadow_setup_state_history appendHistoryEvent failed: ${error.message}`,
        );
      }
    },

    async listHistoryForSymbol(symbol) {
      const { data, error } = await client
        .from("master_brain_shadow_setup_state_history")
        .select("payload")
        .eq("symbol", symbol)
        .order("occurred_at", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) {
        throw new Error(
          `master_brain_shadow_setup_state_history listHistoryForSymbol failed: ${error.message}`,
        );
      }
      return (data ?? []).map((row) => row.payload as ShadowSetupStateHistoryEvent);
    },
  };
}
