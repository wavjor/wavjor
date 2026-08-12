import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { OutcomeEvaluationRepository } from "@/features/outcome-evaluation/in-memory-repository";
import type { OutcomeEvaluation } from "@/features/outcome-evaluation/types";

/**
 * The production `OutcomeEvaluationRepository`, backed by
 * `outcome_evaluations` — see
 * `supabase/migrations/20260813030000_outcome_evaluation_persistence.sql`.
 * Same discipline as `market-scanner/repository.ts`: global/shared truth
 * (an outcome is a fact about the market, not a per-user opinion), no
 * `user_id` column, service-role writes only.
 */

const MAX_BOUNDED_ROWS = 500;

export type SupabaseOutcomeEvaluationRepositoryClients = {
  client: SupabaseClient<Database>;
  adminClient: SupabaseClient<Database>;
};

export function createSupabaseOutcomeEvaluationRepository(
  clients: SupabaseOutcomeEvaluationRepositoryClients,
): OutcomeEvaluationRepository {
  const { client, adminClient } = clients;

  return {
    async listEvaluations() {
      const { data, error } = await client
        .from("outcome_evaluations")
        .select("payload")
        .order("radar_situation_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`outcome_evaluations listEvaluations failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as OutcomeEvaluation);
    },

    async saveEvaluation(record) {
      const { error } = await adminClient.from("outcome_evaluations").upsert(
        {
          radar_situation_id: record.radarSituationId,
          symbol: record.symbol,
          status: record.status,
          direction_outcome: record.directionOutcome,
          payload: record,
          evaluated_at: record.evaluatedAt,
        },
        { onConflict: "radar_situation_id" },
      );
      if (error) throw new Error(`outcome_evaluations saveEvaluation failed: ${error.message}`);
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}
