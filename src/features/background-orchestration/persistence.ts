import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildWavjorIntelligenceContext } from "@/features/intelligence-engine/service";
import { runSignalEngine } from "@/features/signal-engine/service";
import { createSupabaseSignalRepository } from "@/features/signal-engine/repository";
import { runRadarEngine } from "@/features/radar-engine/service";
import { createSupabaseRadarRepository } from "@/features/radar-engine/repository";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type { AffinityProvider } from "@/features/background-orchestration/fanout";
import {
  createSupabaseAffinityProvider,
  createSupabaseOrchestrationRepository,
} from "@/features/background-orchestration/repository";
import { createUserPipelineExecutor } from "@/features/background-orchestration/user-pipeline";
import { getAllBackgroundIntelligenceItemsForUser } from "@/features/background-intelligence/service";
import { materializeBackgroundIntelligenceNotifications } from "@/features/background-intelligence/notification-materialization";
import { createSupabaseBackgroundNotificationRepository } from "@/features/background-intelligence/notification-store";
import {
  loadBackgroundUserContext,
  resolveBootstrapSymbols,
  type BootstrapSymbolResolution,
} from "@/features/background-orchestration/user-context";
import { resolveSharedWatchUniverse } from "@/features/background-orchestration/shared-watch-universe";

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

/**
 * Background User Pipeline Wiring — the production `USER_EVALUATION`
 * executor, fully sessionless: user context loads through the service-role
 * client (every query explicitly scoped by the job's target userId), and
 * the Signal/Radar repositories are constructed with the service-role
 * client for BOTH reads and writes (there is no request-bound RLS client
 * in a background worker; isolation comes from the explicit userId scoping
 * every repository query already applies).
 *
 * Wraps the pure `runUserPipeline` executor with ONE additive, best-effort
 * step: on a successful run, re-reads the SAME just-persisted Signal/Radar
 * state via `getAllBackgroundIntelligenceItemsForUser()` (the same mapping
 * `background-intelligence/service.ts`'s Dashboard read path uses — no
 * second intelligence computation) and materializes any newly-eligible
 * notifications (`materializeBackgroundIntelligenceNotifications()`).
 * Deliberately NOT inside `user-pipeline.ts` itself: notification
 * materialization is lower-stakes than Signal/Radar truth and must never
 * affect `result.ok`/stage counts, so a failure here is caught and logged,
 * never propagated — the pipeline's own "no partial-success lying"
 * guarantee is about Signal/Radar persistence, not about this.
 */
export async function getBackgroundUserPipeline(
  now: string,
): Promise<ReturnType<typeof createUserPipelineExecutor>> {
  const adminClient = createAdminClient();
  const signalRepository = createSupabaseSignalRepository({
    client: adminClient,
    adminClient,
  });
  const radarRepository = createSupabaseRadarRepository({
    client: adminClient,
    adminClient,
  });
  const notificationRepository = createSupabaseBackgroundNotificationRepository(adminClient);

  const runUserPipeline = createUserPipelineExecutor({
    now,
    loadUserContext: (userId) => loadBackgroundUserContext(userId, adminClient),
    buildContext: (input) => buildWavjorIntelligenceContext(input),
    runSignal: (params) => runSignalEngine({ ...params, repository: signalRepository }),
    runRadar: (params) => runRadarEngine({ ...params, repository: radarRepository }),
  });

  return async (params) => {
    const result = await runUserPipeline(params);
    if (result.ok && params.job.userId) {
      try {
        const items = await getAllBackgroundIntelligenceItemsForUser(params.job.userId, {
          signalRepository,
          radarRepository,
        });
        await materializeBackgroundIntelligenceNotifications({
          repository: notificationRepository,
          userId: params.job.userId,
          items,
        });
      } catch (error) {
        console.error(
          "[background-orchestration/persistence] Background Intelligence notification materialization failed — best-effort, never fails the pipeline run",
          error,
        );
      }
    }
    return result;
  };
}

/** Bootstrap scheduling's production symbol resolution — service-role, symbols-only (no quotes at schedule time). */
export async function resolveBootstrapSymbolsForUser(
  userId: string,
): Promise<BootstrapSymbolResolution> {
  const adminClient = createAdminClient();
  return resolveBootstrapSymbols(userId, adminClient);
}

/** Shared Cheap Watch activation — production symbol-universe resolution, service-role, symbols-only (no quotes at resolve time; ACQUIRE_CONTEXT fetches quotes later, only for whichever job actually gets claimed). */
export async function resolveSharedWatchUniverseForProduction(): Promise<string[]> {
  const adminClient = createAdminClient();
  return resolveSharedWatchUniverse(adminClient);
}
