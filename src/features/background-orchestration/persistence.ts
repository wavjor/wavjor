import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type { AffinityProvider } from "@/features/background-orchestration/fanout";
import {
  createSupabaseAffinityProvider,
  createSupabaseOrchestrationRepository,
} from "@/features/background-orchestration/repository";

/**
 * Server-only production wiring — mirrors the signal/radar `persistence.ts`
 * pattern. Orchestration state is internal engine coordination, so only
 * the service-role client is ever constructed (no request-scoped RLS
 * client exists for these tables at all).
 *
 * NOTE: the backing migration (`20260810010000_background_orchestration.sql`)
 * exists locally and has deliberately NOT been applied to the shared
 * Supabase project — until it is, every method fails at query time and
 * `service.ts` reports the failure honestly (never fabricated success).
 */
export async function getOrchestrationRepository(): Promise<OrchestrationRepository> {
  const adminClient = createAdminClient();
  return createSupabaseOrchestrationRepository({ adminClient });
}

export async function getAffinityProvider(): Promise<AffinityProvider> {
  const adminClient = createAdminClient();
  return createSupabaseAffinityProvider({ adminClient });
}
