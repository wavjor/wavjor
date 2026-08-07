import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseReasoningRepository } from "@/features/reasoning-engine/repository";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * The Reasoning Engine persistence's server-only production entry point
 * (Phase 4D.1) — the one module `service.ts` calls for durable storage,
 * exactly mirroring how it already calls `memory-engine/integration.ts`'s
 * `getCompressedMemoryForUser` rather than touching a repository directly.
 * Constructs real Supabase clients per call (cheap — no network round trip
 * until the query itself runs) and delegates to `repository.ts`'s pure,
 * independently-tested factory.
 */

async function buildRepository() {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseReasoningRepository({ client, adminClient });
}

/** Never throws on its own logic errors being swallowed — `service.ts` wraps every call in its own try/catch so a persistence outage never turns a valid reasoning run into a failure. */
export async function saveReasoningResult(userId: string, result: ReasoningResult): Promise<void> {
  const repository = await buildRepository();
  await repository.saveReasoningResult(userId, result);
}

export async function getLatestReasoningResult(
  userId: string,
  findingId: string,
  now: string,
): Promise<ReasoningResult | null> {
  const repository = await buildRepository();
  return repository.getLatestReasoningResult(userId, findingId, now);
}
