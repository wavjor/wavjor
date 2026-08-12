import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OutcomeEvaluationRepository } from "@/features/outcome-evaluation/in-memory-repository";
import { createSupabaseOutcomeEvaluationRepository } from "@/features/outcome-evaluation/repository";

/**
 * NOTE: the backing migration
 * (`20260813030000_outcome_evaluation_persistence.sql`) exists locally and
 * has deliberately NOT been applied to the shared Supabase project — until
 * it is, every repository method fails at query time and the caller's own
 * try/catch degrades to a non-persisted run.
 */
export async function getOutcomeEvaluationRepository(): Promise<OutcomeEvaluationRepository> {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseOutcomeEvaluationRepository({ client, adminClient });
}
