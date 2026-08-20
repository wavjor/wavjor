import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { MarketState } from "@/features/master-brain/global/types";
import type {
  ShadowMarketStateHistoryEvent,
  ShadowMarketStateRecord,
  ShadowMarketStateRepository,
  ShadowMarketStateSaveResult,
} from "@/features/master-brain/shadow/market-state-repository";

/**
 * Master Brain Phase 4 — the production `ShadowMarketStateRepository`,
 * backed by `master_brain_shadow_market_state` /
 * `master_brain_shadow_market_state_history` (see
 * `supabase/migrations/20260821000000_master_brain_market_state_shadow.sql`
 * — written this phase, NOT applied to any remote project — §4.21/§4.25).
 *
 * Same discipline as `master-brain/shadow/supabase-repository.ts`
 * (`SetupState`'s own Supabase repository) with the out-of-order fix that
 * module needed a follow-up migration for already baked in from the start
 * here: `save()` calls a single atomic `INSERT ... ON CONFLICT (market_id)
 * DO UPDATE ... WHERE evaluated_at <= excluded.evaluated_at` RPC
 * (`upsert_master_brain_shadow_market_state`) — never a two-step
 * conditional-UPDATE-then-INSERT-fallback, which is exactly the pattern
 * that turned out to have a genuine first-insert race under concurrent
 * writers (see that migration's own history: `20260820010000` →
 * `20260820020000`/atomic-upsert follow-up). There is only ever one writer
 * for `MarketState` per tick in practice (it's a global singleton, not
 * per-symbol), but the atomic RPC is strictly safer at zero extra cost, so
 * this repository uses it unconditionally rather than relying on that
 * "only one writer" assumption holding forever.
 *
 * Grants: the RPC is `service_role`-only from its own migration (explicit
 * `revoke ... from public, anon, authenticated` + `grant ... to
 * service_role`, in the SAME migration, learned directly from the gap
 * found and fixed for `upsert_master_brain_shadow_setup_state` — this
 * repository's migration never ships the grant without the revoke).
 */

export type SupabaseShadowMarketStateRepositoryClients = {
  /** Any trusted, server-constructed client — the table grants `select` to `authenticated`. */
  client: SupabaseClient<Database>;
  /** Service-role client — every write; the table grants no client insert/update/delete policy, and the RPC is service-role-only. */
  adminClient: SupabaseClient<Database>;
};

const UNIQUE_VIOLATION = "23505";
const MAX_BOUNDED_ROWS = 500;

function toRecord(row: { payload: unknown }): ShadowMarketStateRecord {
  return { mode: "SHADOW", state: row.payload as MarketState };
}

export function createSupabaseShadowMarketStateRepository(
  clients: SupabaseShadowMarketStateRepositoryClients,
): ShadowMarketStateRepository {
  const { client, adminClient } = clients;

  return {
    async getLatest() {
      const { data, error } = await client
        .from("master_brain_shadow_market_state")
        .select("payload")
        .eq("market_id", "GLOBAL")
        .maybeSingle();
      if (error) {
        throw new Error(`master_brain_shadow_market_state getLatest failed: ${error.message}`);
      }
      return data ? toRecord(data) : null;
    },

    async save(record): Promise<ShadowMarketStateSaveResult> {
      const state = record.state;
      const { data: applied, error } = await adminClient.rpc(
        "upsert_master_brain_shadow_market_state",
        {
          p_market_id: state.marketId,
          p_mode: record.mode,
          p_index_symbol: state.indexSymbol,
          p_regime_label: state.regime.label,
          p_risk_appetite: state.riskAppetite.state,
          p_volatility_band: state.volatilityRegime.band,
          p_breadth_state: state.breadth.state,
          p_state_hash: state.stateHash,
          p_payload: state,
          p_evaluated_at: state.version.evaluatedAt,
        },
      );
      if (error) {
        throw new Error(`master_brain_shadow_market_state save (rpc) failed: ${error.message}`);
      }
      return { applied: Boolean(applied) };
    },

    async appendHistoryEvent(event: ShadowMarketStateHistoryEvent) {
      const { error } = await adminClient.from("master_brain_shadow_market_state_history").insert({
        event_id: event.eventId,
        market_id: event.marketId,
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
          `master_brain_shadow_market_state_history appendHistoryEvent failed: ${error.message}`,
        );
      }
    },

    async listHistory() {
      const { data, error } = await client
        .from("master_brain_shadow_market_state_history")
        .select("payload")
        .eq("market_id", "GLOBAL")
        .order("occurred_at", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) {
        throw new Error(
          `master_brain_shadow_market_state_history listHistory failed: ${error.message}`,
        );
      }
      return (data ?? []).map((row) => row.payload as ShadowMarketStateHistoryEvent);
    },
  };
}
