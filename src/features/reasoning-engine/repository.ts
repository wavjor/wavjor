import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * The Reasoning Engine's production repository (Phase 4D.1) — durable
 * counterpart to `cache.ts`'s in-memory `Map`. Stores/reads the exact same
 * `ReasoningResult` `service.ts` already computes; never reconstructs one
 * field-by-field from normalized columns, and never mutates `payload` on
 * the way in or out. This file is server-only and the only module in this
 * feature allowed to import `@supabase/supabase-js`, matching
 * `memory-engine/repository.ts`'s own discipline.
 */

type ReasoningResultRow = Database["public"]["Tables"]["reasoning_results"]["Row"];
type ReasoningResultInsert = Database["public"]["Tables"]["reasoning_results"]["Insert"];

export type ReasoningRepositoryClients = {
  /** RLS-scoped, request-bound client — used for the one read this repository issues. */
  client: SupabaseClient<Database>;
  /**
   * Service-role client — required for every write. No insert/update/delete
   * RLS policy exists for `reasoning_results` at all (see the Phase 4D.1
   * migration's own comment): a `ReasoningResult` is always server-computed,
   * never client-supplied, so writes only ever go through this client,
   * which bypasses RLS entirely.
   */
  adminClient: SupabaseClient<Database>;
};

export type ReasoningRepository = {
  saveReasoningResult(userId: string, result: ReasoningResult): Promise<void>;
  /** Bounded (`limit(1)`) and deterministic (`order by created_at desc`) — the newest non-expired row for this user+finding, or `null` when none exists. Never returns a row past its own `expires_at` — that filter is applied in the query itself, not client-side. */
  getLatestReasoningResult(
    userId: string,
    findingId: string,
    now: string,
  ): Promise<ReasoningResult | null>;
};

function resultToInsertRow(userId: string, result: ReasoningResult): ReasoningResultInsert {
  return {
    id: result.reasoningId,
    user_id: userId,
    finding_id: result.findingId,
    request_id: result.requestId,
    cache_fingerprint: result.cacheFingerprint,
    mode: result.mode,
    status: result.status,
    confidence_tier: result.confidence.tier,
    confidence_score: result.confidence.score,
    deterministic_version: result.deterministicVersion,
    payload: result,
    created_at: result.generatedAt,
    expires_at: result.expiresAt,
  };
}

function rowToResult(row: Pick<ReasoningResultRow, "payload">): ReasoningResult {
  return row.payload as ReasoningResult;
}

/**
 * Builds a `ReasoningRepository` backed by real Supabase persistence. No
 * method here constructs its own connection — this module never calls
 * `createClient()`/`createAdminClient()` itself, so it's fully testable
 * against a mocked `SupabaseClient` (`repository.test.ts`) and never
 * accidentally reaches for a different session than the one the caller
 * (`persistence.ts`) resolved.
 */
export function createSupabaseReasoningRepository(
  clients: ReasoningRepositoryClients,
): ReasoningRepository {
  const { client, adminClient } = clients;

  return {
    async saveReasoningResult(userId, result) {
      const { error } = await adminClient
        .from("reasoning_results")
        .insert(resultToInsertRow(userId, result));
      if (error) throw new Error(`reasoning_results insert failed: ${error.message}`);
    },

    async getLatestReasoningResult(userId, findingId, now) {
      const { data, error } = await client
        .from("reasoning_results")
        .select("payload")
        .eq("user_id", userId)
        .eq("finding_id", findingId)
        .gt("expires_at", now)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error)
        throw new Error(`reasoning_results getLatestReasoningResult failed: ${error.message}`);
      return data ? rowToResult(data) : null;
    },
  };
}
