import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import type { SignalHistoryEvent, SignalRecord } from "@/features/signal-engine/types";

/**
 * The production `SignalRepository` (interface in
 * `in-memory-repository.ts`), backed by the `signal_states` /
 * `signal_history` tables — see
 * `supabase/migrations/20260809000000_signal_engine_persistence.sql`.
 * Same discipline as `memory-engine/repository.ts` and
 * `reasoning-engine/repository.ts`:
 * - server-only; the only Signal Engine module importing supabase-js.
 * - never constructs its own clients — the caller hands them in, so this
 *   is fully testable against a mocked `SupabaseClient`.
 * - `payload` is the authoritative, verbatim record; the extra columns
 *   exist only for indexed lookup and are never used to reconstruct one.
 * - `signal_history` is APPEND-ONLY: writes are plain inserts, a duplicate
 *   event_id violates the primary key and throws — an existing history
 *   row is physically unrewritable through this module (no update/upsert
 *   call on that table exists here at all).
 */

type SignalStateRow = Database["public"]["Tables"]["signal_states"]["Row"];

/** Bounds every read — same hard-ceiling discipline as `memory-engine/repository.ts`'s `MAX_BOUNDED_ROWS`. */
const MAX_BOUNDED_ROWS = 500;

export type SupabaseSignalRepositoryClients = {
  /** RLS-scoped, request-bound client — used for every read (owner-only select policies). */
  client: SupabaseClient<Database>;
  /**
   * Service-role client — required for every write: a `SignalRecord` is
   * always server-computed (never client-supplied input), so the migration
   * deliberately grants no insert/update policy to the authenticated role
   * at all; writes must bypass RLS via the service-role client, exactly
   * mirroring `reasoning_results`' own write model.
   */
  adminClient: SupabaseClient<Database>;
};

function rowToRecord(row: Pick<SignalStateRow, "payload">): SignalRecord {
  return row.payload as SignalRecord;
}

export function createSupabaseSignalRepository(
  clients: SupabaseSignalRepositoryClients,
): SignalRepository {
  const { client, adminClient } = clients;

  return {
    async getSignalState(userId, signalId) {
      const { data, error } = await client
        .from("signal_states")
        .select("payload")
        .eq("user_id", userId)
        .eq("signal_id", signalId)
        .maybeSingle();
      if (error) throw new Error(`signal_states getSignalState failed: ${error.message}`);
      return data ? rowToRecord(data) : null;
    },

    async listSignalStates(userId) {
      const { data, error } = await client
        .from("signal_states")
        .select("payload")
        .eq("user_id", userId)
        .order("signal_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`signal_states listSignalStates failed: ${error.message}`);
      return (data ?? []).map(rowToRecord);
    },

    async saveSignalState(userId, record) {
      const { error } = await adminClient.from("signal_states").upsert(
        {
          user_id: userId,
          signal_id: record.signalId,
          symbol: record.symbol,
          lifecycle: record.lifecycle,
          direction: record.direction,
          action_direction: record.actionDirection,
          strength_score: record.strength.score,
          history_event_count: record.historyEventCount,
          payload: record,
          created_at: record.createdAt,
          updated_at: record.updatedAt,
        },
        { onConflict: "user_id,signal_id" },
      );
      if (error) throw new Error(`signal_states saveSignalState failed: ${error.message}`);
    },

    async appendHistoryEvents(userId, events) {
      if (events.length === 0) return;
      // Plain insert, never upsert: a duplicate event_id must FAIL, not
      // overwrite — append-only enforcement at the database boundary.
      const { error } = await adminClient.from("signal_history").insert(
        events.map((event: SignalHistoryEvent) => ({
          user_id: userId,
          event_id: event.eventId,
          signal_id: event.signalId,
          occurred_at: event.occurredAt,
          new_lifecycle: event.newLifecycle,
          payload: event,
        })),
      );
      if (error) throw new Error(`signal_history appendHistoryEvents failed: ${error.message}`);
    },

    async listHistoryEvents(userId, signalId) {
      const { data, error } = await client
        .from("signal_history")
        .select("payload")
        .eq("user_id", userId)
        .eq("signal_id", signalId)
        .order("occurred_at", { ascending: true })
        .order("event_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`signal_history listHistoryEvents failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as SignalHistoryEvent);
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}
