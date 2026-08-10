import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { ReasoningFeedback, ReasoningFeedbackType } from "@/features/reasoning-engine/types";

/**
 * The Reasoning Engine feedback repository (Phase 4D.2). Unlike
 * `repository.ts` (`reasoning_results`), this never needs a service-role
 * client: a feedback row is always the CALLER's own — the RLS-scoped,
 * request-bound client is both sufficient and correct here, since the
 * migration's own insert/update policies already enforce "owner only, and
 * only against a `reasoning_results` row that same owner also owns." No
 * method here constructs its own connection — `actions.ts` supplies the
 * client it already resolved via `resolveSession()`.
 */

type ReasoningFeedbackRow = Database["public"]["Tables"]["reasoning_feedback"]["Row"];

export type ReasoningFeedbackRepository = {
  /** Upserts on `(user_id, reasoning_result_id)` — a repeat call for the same result updates the existing row (Phase 4D.2's "one current row" rule) rather than accumulating history. Never touches `reasoning_results` itself. */
  setReasoningFeedback(
    userId: string,
    reasoningResultId: string,
    feedbackType: ReasoningFeedbackType,
    now: string,
  ): Promise<ReasoningFeedback>;
  getReasoningFeedback(
    userId: string,
    reasoningResultId: string,
  ): Promise<ReasoningFeedback | null>;
};

function rowToFeedback(row: ReasoningFeedbackRow): ReasoningFeedback {
  return {
    id: row.id,
    userId: row.user_id,
    reasoningResultId: row.reasoning_result_id,
    feedbackType: row.feedback_type,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createSupabaseReasoningFeedbackRepository(
  client: SupabaseClient<Database>,
): ReasoningFeedbackRepository {
  return {
    async setReasoningFeedback(userId, reasoningResultId, feedbackType, now) {
      const { data, error } = await client
        .from("reasoning_feedback")
        .upsert(
          {
            user_id: userId,
            reasoning_result_id: reasoningResultId,
            feedback_type: feedbackType,
            updated_at: now,
          },
          { onConflict: "user_id,reasoning_result_id" },
        )
        .select()
        .single();
      if (error) throw new Error(`reasoning_feedback upsert failed: ${error.message}`);
      return rowToFeedback(data);
    },

    async getReasoningFeedback(userId, reasoningResultId) {
      const { data, error } = await client
        .from("reasoning_feedback")
        .select("*")
        .eq("user_id", userId)
        .eq("reasoning_result_id", reasoningResultId)
        .maybeSingle();
      if (error)
        throw new Error(`reasoning_feedback getReasoningFeedback failed: ${error.message}`);
      return data ? rowToFeedback(data) : null;
    },
  };
}
