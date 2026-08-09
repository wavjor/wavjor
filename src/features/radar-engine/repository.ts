import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { RadarHistoryEvent, RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * The production `RadarRepository` (interface in `in-memory-repository.ts`),
 * backed by `radar_situations` / `radar_history` — see
 * `supabase/migrations/20260810000000_radar_engine_persistence.sql`. Same
 * discipline as `signal-engine/repository.ts`:
 * - server-only; the only Radar module importing supabase-js.
 * - never constructs its own clients — fully testable against mocks.
 * - `payload` is the authoritative verbatim record; the extra columns exist
 *   only for indexed lookup and are never used to reconstruct one.
 * - `radar_history` is APPEND-ONLY: plain inserts, a duplicate event_id
 *   violates the primary key and throws — no update/upsert call on that
 *   table exists here at all.
 */

/** Bounds every read — same hard-ceiling discipline as the other engine repositories. */
const MAX_BOUNDED_ROWS = 500;

export type SupabaseRadarRepositoryClients = {
  /** RLS-scoped, request-bound client — every read (owner-only select policies). */
  client: SupabaseClient<Database>;
  /** Service-role client — every write: a RadarSituationRecord is always server-computed, so the migration grants no client write policy at all. */
  adminClient: SupabaseClient<Database>;
};

export function createSupabaseRadarRepository(
  clients: SupabaseRadarRepositoryClients,
): RadarRepository {
  const { client, adminClient } = clients;

  return {
    async getSituation(userId, radarSituationId) {
      const { data, error } = await client
        .from("radar_situations")
        .select("payload")
        .eq("user_id", userId)
        .eq("situation_id", radarSituationId)
        .maybeSingle();
      if (error) throw new Error(`radar_situations getSituation failed: ${error.message}`);
      return data ? (data.payload as RadarSituationRecord) : null;
    },

    async listSituations(userId) {
      const { data, error } = await client
        .from("radar_situations")
        .select("payload")
        .eq("user_id", userId)
        .order("situation_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`radar_situations listSituations failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as RadarSituationRecord);
    },

    async saveSituation(userId, record) {
      const { error } = await adminClient.from("radar_situations").upsert(
        {
          user_id: userId,
          situation_id: record.radarSituationId,
          identity_key: record.identityKey,
          area: record.area,
          lifecycle: record.lifecycle,
          severity_band: record.severity.band,
          primary_symbol: record.primarySymbol,
          history_event_count: record.historyEventCount,
          payload: record,
          created_at: record.createdAt,
          updated_at: record.updatedAt,
        },
        { onConflict: "user_id,situation_id" },
      );
      if (error) throw new Error(`radar_situations saveSituation failed: ${error.message}`);
    },

    async appendHistoryEvents(userId, events) {
      if (events.length === 0) return;
      // Plain insert, never upsert: a duplicate event_id must FAIL, not
      // overwrite — append-only enforcement at the database boundary.
      const { error } = await adminClient.from("radar_history").insert(
        events.map((event: RadarHistoryEvent) => ({
          user_id: userId,
          event_id: event.eventId,
          situation_id: event.radarSituationId,
          occurred_at: event.occurredAt,
          new_lifecycle: event.newLifecycle,
          payload: event,
        })),
      );
      if (error) throw new Error(`radar_history appendHistoryEvents failed: ${error.message}`);
    },

    async listHistoryEvents(userId, radarSituationId) {
      const { data, error } = await client
        .from("radar_history")
        .select("payload")
        .eq("user_id", userId)
        .eq("situation_id", radarSituationId)
        .order("occurred_at", { ascending: true })
        .order("event_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`radar_history listHistoryEvents failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as RadarHistoryEvent);
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}
