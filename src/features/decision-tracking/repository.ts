import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { DecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import type { DecisionEventSeverity, DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import { normalizeDecisionSnapshotPayload } from "@/features/decision-tracking/snapshot-normalize";

/**
 * The production `DecisionTrackingRepository` (interface in
 * `in-memory-repository.ts`), backed by `decision_snapshots` /
 * `decision_events` — see
 * `supabase/migrations/20260814040000_decision_tracking_persistence.sql`.
 * Same discipline as `radar-engine/repository.ts`:
 * - server-only; the only decision-tracking module importing supabase-js.
 * - never constructs its own clients — fully testable against mocks.
 * - `payload` is the authoritative verbatim record; the extra columns exist
 *   only for indexed lookup and are never used to reconstruct one.
 *
 * OUT-OF-ORDER SAFETY (Phase 38): `saveSnapshot` never uses a plain
 * `upsert()` — that would blindly overwrite a newer stored row with a
 * stale, late-arriving one. Instead it does a conditional UPDATE guarded by
 * `version < incoming.version`; if zero rows matched (either no row exists
 * yet, or the stored version is already >= incoming), it falls back to a
 * plain INSERT, which itself fails harmlessly on a primary-key conflict
 * (row already exists — meaning the UPDATE's version guard is what
 * rejected it) rather than corrupting state.
 *
 * IDEMPOTENCY (Phase 39): `appendEvent` treats a duplicate `event_id`
 * primary-key violation as a silent success, never a throw — a retried
 * evaluation is safe by construction.
 */

/** Bounds every read — same hard-ceiling discipline as the other engine repositories. */
const MAX_BOUNDED_ROWS = 500;

const UNIQUE_VIOLATION = "23505";

const SEVERITY_ORDER: DecisionEventSeverity[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
function severitiesAtLeast(min: DecisionEventSeverity): DecisionEventSeverity[] {
  const minRank = SEVERITY_ORDER.indexOf(min);
  return SEVERITY_ORDER.filter((_, rank) => rank >= minRank);
}

export type SupabaseDecisionTrackingRepositoryClients = {
  /** RLS-scoped, request-bound client — every read (owner-only select policies). */
  client: SupabaseClient<Database>;
  /** Service-role client — every write: a DecisionSnapshot/DecisionTransition is always server-computed, so the migration grants no client write policy at all. */
  adminClient: SupabaseClient<Database>;
};

export function createSupabaseDecisionTrackingRepository(
  clients: SupabaseDecisionTrackingRepositoryClients,
): DecisionTrackingRepository {
  const { client, adminClient } = clients;

  return {
    async getLatestSnapshot(userId, symbol) {
      const { data, error } = await client
        .from("decision_snapshots")
        .select("payload")
        .eq("user_id", userId)
        .eq("symbol", symbol)
        .maybeSingle();
      if (error) throw new Error(`decision_snapshots getLatestSnapshot failed: ${error.message}`);
      return data ? normalizeDecisionSnapshotPayload(data.payload) : null;
    },

    async listLatestSnapshots(userId, symbols) {
      const result = new Map<string, DecisionSnapshot>();
      if (symbols.length === 0) return result;
      const { data, error } = await client
        .from("decision_snapshots")
        .select("symbol, payload")
        .eq("user_id", userId)
        .in("symbol", symbols)
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`decision_snapshots listLatestSnapshots failed: ${error.message}`);
      for (const row of data ?? []) {
        result.set(row.symbol, normalizeDecisionSnapshotPayload(row.payload));
      }
      return result;
    },

    async listSnapshotsForUser(userId) {
      const { data, error } = await client
        .from("decision_snapshots")
        .select("payload")
        .eq("user_id", userId)
        .order("symbol", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`decision_snapshots listSnapshotsForUser failed: ${error.message}`);
      return (data ?? []).map((row) => normalizeDecisionSnapshotPayload(row.payload));
    },

    async saveSnapshot(userId, snapshot) {
      const nowIso = new Date().toISOString();
      const columns = {
        user_id: userId,
        symbol: snapshot.symbol,
        version: snapshot.version,
        action: snapshot.action,
        owned: snapshot.owned,
        thesis_health_state: snapshot.thesisHealthState,
        observed_at: snapshot.observedAt,
        payload: snapshot,
      };

      const { data: updated, error: updateError } = await adminClient
        .from("decision_snapshots")
        .update({ ...columns, updated_at: nowIso })
        .eq("user_id", userId)
        .eq("symbol", snapshot.symbol)
        .lt("version", snapshot.version)
        .select("symbol");
      if (updateError) throw new Error(`decision_snapshots saveSnapshot (update) failed: ${updateError.message}`);
      if (updated && updated.length > 0) return;

      // No row updated: either this symbol has never been evaluated (insert
      // it) or a version >= this one already exists (out-of-order — the
      // insert below fails on the primary key and is swallowed).
      const { error: insertError } = await adminClient
        .from("decision_snapshots")
        .insert({ ...columns, created_at: nowIso, updated_at: nowIso });
      if (insertError) {
        if (insertError.code === UNIQUE_VIOLATION) return;
        throw new Error(`decision_snapshots saveSnapshot (insert) failed: ${insertError.message}`);
      }
    },

    async appendEvent(userId, event) {
      const { error } = await adminClient.from("decision_events").insert({
        user_id: userId,
        event_id: event.eventId,
        symbol: event.symbol,
        occurred_at: event.occurredAt,
        from_action: event.from,
        to_action: event.to,
        severity: event.severity,
        payload: event as unknown as DecisionTransition,
      });
      if (error) {
        if (error.code === UNIQUE_VIOLATION) return; // idempotent retry — silent no-op
        throw new Error(`decision_events appendEvent failed: ${error.message}`);
      }
    },

    async listRecentEvents(userId, filter) {
      let query = client.from("decision_events").select("payload").eq("user_id", userId);
      if (filter.symbol) query = query.eq("symbol", filter.symbol);
      if (filter.sinceIso) query = query.gte("occurred_at", filter.sinceIso);
      if (filter.minSeverity) query = query.in("severity", severitiesAtLeast(filter.minSeverity));
      const { data, error } = await query.order("occurred_at", { ascending: true }).limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`decision_events listRecentEvents failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as DecisionTransition);
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}
