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
 * OUT-OF-ORDER / STALE-WRITE PROTECTION (§3.4) — mirrors
 * `decision-tracking/repository.ts`'s proven `saveSnapshot` pattern
 * (conditional UPDATE, INSERT fallback, unique-violation swallowed) with
 * ONE deliberate difference: the UPDATE guard here is `evaluated_at <=
 * incoming.evaluatedAt` (`.lte`), not strictly `<`. An EQUAL `evaluatedAt`
 * is a retried evaluation of the literal same instant — by construction
 * (the same deterministic adapter over the same signal) its payload is
 * identical, so re-applying it is safe and should count as `applied: true`
 * (idempotent), never as a rejected stale write. Only a STRICTLY OLDER
 * incoming `evaluatedAt` (existing row's `evaluated_at` is greater) fails
 * both the UPDATE guard and the INSERT's primary-key uniqueness — that, and
 * only that, is reported as `applied: false`. No in-process mutex: the
 * guard is enforced by Postgres itself via the conditional UPDATE, safe
 * across distributed workers.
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
      const nowIso = new Date().toISOString();
      const columns = stateColumns(record.state);

      const { data: updated, error: updateError } = await adminClient
        .from("master_brain_shadow_setup_state")
        .update({ ...columns, updated_at: nowIso })
        .eq("symbol", record.state.symbol)
        .lte("evaluated_at", record.state.version.evaluatedAt)
        .select("symbol");
      if (updateError) {
        throw new Error(
          `master_brain_shadow_setup_state save (update) failed: ${updateError.message}`,
        );
      }
      if (updated && updated.length > 0) return { applied: true };

      // No row updated: either this symbol has never been evaluated (insert
      // it) or the stored evaluated_at is strictly newer than this one
      // (out-of-order — the insert below fails on the primary key, which
      // means "applied: false", never a corrupted overwrite).
      const { error: insertError } = await adminClient
        .from("master_brain_shadow_setup_state")
        .insert({ ...columns, created_at: nowIso, updated_at: nowIso });
      if (insertError) {
        if (insertError.code === UNIQUE_VIOLATION) return { applied: false };
        throw new Error(
          `master_brain_shadow_setup_state save (insert) failed: ${insertError.message}`,
        );
      }
      return { applied: true };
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
