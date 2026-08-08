import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSupabaseMemoryRepository } from "@/features/memory-engine/repository";
import type { MemoryRepository } from "@/features/memory-engine/in-memory-repository";

/**
 * The Memory Engine persistence's server-only production entry point (Phase
 * 3D) — the one module `integration.ts` calls to resolve a durable,
 * Supabase-backed `MemoryRepository` for a real request, exactly mirroring
 * how `reasoning-engine/persistence.ts` resolves its own repository.
 * Constructs real Supabase clients per call (cheap — no network round trip
 * until the query itself runs) and delegates to `repository.ts`'s pure,
 * independently-tested factory. Never a module-level singleton — no global
 * mutable production state; every caller gets its own request-scoped
 * clients, bound to that request's own session.
 *
 * Exposes nothing about Supabase itself beyond this one factory — every
 * other Memory Engine module (`orchestrator.ts`, `write-policy.ts`,
 * `read-policy.ts`, `decay.ts`, `dedup.ts`, `conflict.ts`, `ranking.ts`,
 * `taxonomy.ts`) stays exactly as deterministic/storage-agnostic as it was
 * before this file existed.
 */
export async function getProductionMemoryRepository(): Promise<MemoryRepository> {
  const client = await createClient();
  const adminClient = createAdminClient();
  return createSupabaseMemoryRepository({ client, adminClient });
}
