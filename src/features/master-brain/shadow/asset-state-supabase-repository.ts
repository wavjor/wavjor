import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { AssetState } from "@/features/master-brain/global/types";
import type {
  ShadowAssetStateHistoryEvent,
  ShadowAssetStateRecord,
  ShadowAssetStateRepository,
  ShadowAssetStateSaveResult,
} from "@/features/master-brain/shadow/asset-state-repository";

/**
 * Master Brain Phase 5 — the production `ShadowAssetStateRepository`,
 * backed by `master_brain_shadow_asset_state` /
 * `master_brain_shadow_asset_state_history` (see
 * `supabase/migrations/20260822000000_master_brain_asset_state_shadow.sql`
 * — NOT applied remotely this phase, §5.24/§5.30). Same discipline as
 * `shadow/supabase-repository.ts` (SetupState's own): server-only, never
 * constructs its own clients, `payload` is the authoritative verbatim
 * `AssetState`, writes use the service-role client only via the atomic
 * upsert RPC.
 */

const UNIQUE_VIOLATION = "23505";

/** Bounds every multi-row read — same hard-ceiling discipline as every other engine repository in this codebase. */
const MAX_BOUNDED_ROWS = 500;

function toRecord(row: { payload: unknown }): ShadowAssetStateRecord {
  const state = row.payload as AssetState;
  return { mode: "SHADOW", state };
}

function stateColumns(state: AssetState) {
  return {
    symbol: state.symbol,
    mode: "SHADOW" as const,
    asset_class: state.identity.assetClass,
    archetype_label: state.setupArchetype.label,
    trend_alignment: state.trendDNA.alignment,
    momentum_state: state.momentumQuality.state,
    relative_strength_state: state.relativeStrength.vsMarket.state,
    reliability_band: state.reliability.band,
    state_hash: state.stateHash,
    payload: state,
    evaluated_at: state.version.evaluatedAt,
  };
}

export type SupabaseShadowAssetStateRepositoryClients = {
  /** Any trusted, server-constructed client — both tables grant `select` to `authenticated`. */
  client: SupabaseClient<Database>;
  /** Service-role client — every write; neither table grants a client insert/update/delete policy. */
  adminClient: SupabaseClient<Database>;
};

export function createSupabaseShadowAssetStateRepository(
  clients: SupabaseShadowAssetStateRepositoryClients,
): ShadowAssetStateRepository {
  const { client, adminClient } = clients;

  return {
    async getLatest(symbol) {
      const { data, error } = await client
        .from("master_brain_shadow_asset_state")
        .select("payload")
        .eq("symbol", symbol)
        .maybeSingle();
      if (error) {
        throw new Error(`master_brain_shadow_asset_state getLatest failed: ${error.message}`);
      }
      return data ? toRecord(data) : null;
    },

    async listLatestForSymbols(symbols) {
      const result = new Map<string, ShadowAssetStateRecord>();
      if (symbols.length === 0) return result;
      const { data, error } = await client
        .from("master_brain_shadow_asset_state")
        .select("symbol, payload")
        .in("symbol", symbols)
        .limit(MAX_BOUNDED_ROWS);
      if (error) {
        throw new Error(
          `master_brain_shadow_asset_state listLatestForSymbols failed: ${error.message}`,
        );
      }
      for (const row of data ?? []) {
        result.set(row.symbol, toRecord(row));
      }
      return result;
    },

    async save(record): Promise<ShadowAssetStateSaveResult> {
      const columns = stateColumns(record.state);

      const { data: applied, error } = await adminClient.rpc(
        "upsert_master_brain_shadow_asset_state",
        {
          p_symbol: columns.symbol,
          p_mode: columns.mode,
          p_asset_class: columns.asset_class,
          p_archetype_label: columns.archetype_label,
          p_trend_alignment: columns.trend_alignment,
          p_momentum_state: columns.momentum_state,
          p_relative_strength_state: columns.relative_strength_state,
          p_reliability_band: columns.reliability_band,
          p_state_hash: columns.state_hash,
          p_payload: columns.payload,
          p_evaluated_at: columns.evaluated_at,
        },
      );
      if (error) {
        throw new Error(`master_brain_shadow_asset_state save (rpc) failed: ${error.message}`);
      }
      return { applied: Boolean(applied) };
    },

    async appendHistoryEvent(event: ShadowAssetStateHistoryEvent) {
      const { error } = await adminClient.from("master_brain_shadow_asset_state_history").insert({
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
          `master_brain_shadow_asset_state_history appendHistoryEvent failed: ${error.message}`,
        );
      }
    },

    async listHistoryForSymbol(symbol) {
      const { data, error } = await client
        .from("master_brain_shadow_asset_state_history")
        .select("payload")
        .eq("symbol", symbol)
        .order("occurred_at", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) {
        throw new Error(
          `master_brain_shadow_asset_state_history listHistoryForSymbol failed: ${error.message}`,
        );
      }
      return (data ?? []).map((row) => row.payload as ShadowAssetStateHistoryEvent);
    },
  };
}
