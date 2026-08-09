import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import { createSupabaseSignalRepository } from "@/features/signal-engine/repository";

/**
 * The Signal Engine persistence's server-only production entry point —
 * mirrors `reasoning-engine/persistence.ts` exactly: constructs real
 * Supabase clients per call (cheap — no network round trip until a query
 * runs) and delegates to `repository.ts`'s pure, independently-tested
 * factory. `service.ts` is the only intended caller.
 *
 * NOTE: the backing migration
 * (`20260809000000_signal_engine_persistence.sql`) exists locally and has
 * deliberately NOT been applied to the shared Supabase project — until it
 * is, every repository method fails at query time, and `service.ts`'s own
 * try/catch degrades the run to non-persisted (never a thrown error, never
 * fabricated state).
 */
export async function getSignalRepository(): Promise<SignalRepository> {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseSignalRepository({ client, adminClient });
}
