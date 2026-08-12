import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { MarketScannerRepository } from "@/features/market-scanner/in-memory-repository";
import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * The production `MarketScannerRepository`, backed by `global_candidates`
 * — see
 * `supabase/migrations/20260813010000_market_scanner_persistence.sql`.
 * Same discipline as `radar-engine/repository.ts`:
 * - server-only; the only Market Scanner module importing supabase-js.
 * - never constructs its own clients — fully testable against mocks.
 * - `payload` is the authoritative verbatim record; the extra columns exist
 *   only for indexed lookup and are never used to reconstruct one.
 * - writes use the SERVICE-ROLE client only — `global_candidates` has no
 *   per-user owner to scope a request-bound client's RLS policy against
 *   (it's global truth, not a user-owned row), and the scanner itself is a
 *   background/server process, never a direct client write.
 */

const MAX_BOUNDED_ROWS = 200; // matches `universe.ts`'s `MAX_UNIVERSE_SIZE`.

export type SupabaseMarketScannerRepositoryClients = {
  /** RLS-scoped or service-role client — every read (global_candidates grants authenticated SELECT). */
  client: SupabaseClient<Database>;
  /** Service-role client — every write. */
  adminClient: SupabaseClient<Database>;
};

export function createSupabaseMarketScannerRepository(
  clients: SupabaseMarketScannerRepositoryClients,
): MarketScannerRepository {
  const { client, adminClient } = clients;

  return {
    async listCandidates() {
      const { data, error } = await client
        .from("global_candidates")
        .select("payload")
        .order("candidate_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`global_candidates listCandidates failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as GlobalCandidateState);
    },

    async getCandidate(candidateId) {
      const { data, error } = await client
        .from("global_candidates")
        .select("payload")
        .eq("candidate_id", candidateId)
        .maybeSingle();
      if (error) throw new Error(`global_candidates getCandidate failed: ${error.message}`);
      return data ? (data.payload as GlobalCandidateState) : null;
    },

    async saveCandidate(record) {
      const { error } = await adminClient.from("global_candidates").upsert(
        {
          candidate_id: record.candidateId,
          symbol: record.symbol,
          asset_class: record.assetClass,
          coverage: record.coverage,
          qualifies: record.filter.qualifies,
          payload: record,
          first_detected_at: record.firstDetectedAt,
          updated_at: record.updatedAt,
        },
        { onConflict: "candidate_id" },
      );
      if (error) throw new Error(`global_candidates saveCandidate failed: ${error.message}`);
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}
