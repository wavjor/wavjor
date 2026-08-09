import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { createSupabaseRadarRepository } from "@/features/radar-engine/repository";

/**
 * The Radar Engine persistence's server-only production entry point —
 * mirrors `signal-engine/persistence.ts` exactly. Constructs real Supabase
 * clients per call and delegates to `repository.ts`'s pure factory;
 * `service.ts` is the only intended caller.
 *
 * NOTE: the backing migration
 * (`20260810000000_radar_engine_persistence.sql`) exists locally and has
 * deliberately NOT been applied to the shared Supabase project — until it
 * is, every repository method fails at query time and `service.ts`'s own
 * try/catch degrades the run to non-persisted (never a thrown error, never
 * fabricated state).
 */
export async function getRadarRepository(): Promise<RadarRepository> {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseRadarRepository({ client, adminClient });
}
