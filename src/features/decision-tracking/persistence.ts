import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { DecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { createSupabaseDecisionTrackingRepository } from "@/features/decision-tracking/repository";

/**
 * The Decision Tracking persistence's server-only production entry point —
 * mirrors `radar-engine/persistence.ts` exactly. Constructs real Supabase
 * clients per call and delegates to `repository.ts`'s pure factory;
 * `service.ts` is the only intended caller.
 *
 * NOTE: the backing migration
 * (`20260814040000_decision_tracking_persistence.sql`) exists locally and
 * has deliberately NOT been applied to the shared Supabase project — until
 * it is, every repository method fails at query time and `service.ts`'s own
 * try/catch degrades the run to non-persisted (never a thrown error, never
 * fabricated state).
 */
export async function getDecisionTrackingRepository(): Promise<DecisionTrackingRepository> {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseDecisionTrackingRepository({ client, adminClient });
}
