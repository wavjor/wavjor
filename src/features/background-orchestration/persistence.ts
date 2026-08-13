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
import { createSupabaseMarketScannerRepository } from "@/features/market-scanner/repository";
import type { GlobalCandidateState } from "@/features/market-scanner/types";
import { loadPersonalRelevanceProfileForUser } from "@/features/personal-relevance/profile-service";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import {
  GLOBAL_MARKET_SCANNER_FLAG_KEY,
  USER_DISCOVERY_ROLLOUT_FLAG_KEY,
} from "@/features/feature-flags/keys";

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

/**
 * The `global_market_scanner` flag check `service.ts`'s
 * `scheduleGlobalMarketScan` defaults to — evaluated with no `userId` (a
 * purely global, non-per-user concern; see `feature-flags/keys.ts`).
 * Service-role client, same rationale as every other read in this file.
 */
export async function resolveGlobalScannerFlagForProduction(): Promise<boolean> {
  const adminClient = createAdminClient();
  return isFeatureFlagEnabled({ key: GLOBAL_MARKET_SCANNER_FLAG_KEY, client: adminClient });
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
/**
 * Reads the Global Scanner's already-persisted `global_candidates` ONCE —
 * the caller (`getBackgroundUserPipeline`) is itself called once per
 * `runDueOrchestration` tick, so this one read is shared by every
 * `USER_EVALUATION` job the tick processes (never re-fetched per user —
 * the same O(global symbols), not O(users), discipline the scanner itself
 * follows). Service-role client for BOTH read and write, same rationale as
 * every other repository construction in this file: no request-bound RLS
 * client exists in a background worker.
 *
 * Fails closed to `[]` on any read failure — a Global Scanner outage or a
 * not-yet-applied `global_candidates` migration must never block a user's
 * own portfolio/watchlist Radar evaluation (`discoveryCandidates` is an
 * additive input; an empty list simply means zero discovery-origin
 * situations get merged in this run, exactly like "the scanner hasn't
 * found anything yet").
 */
async function resolveDiscoveryCandidatesForProduction(
  adminClient: ReturnType<typeof createAdminClient>,
): Promise<GlobalCandidateState[]> {
  try {
    const marketScannerRepository = createSupabaseMarketScannerRepository({
      client: adminClient,
      adminClient,
    });
    return await marketScannerRepository.listCandidates();
  } catch (error) {
    console.error(
      "[background-orchestration/persistence] loading global_candidates failed — continuing with zero discovery candidates this tick",
      error,
    );
    return [];
  }
}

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
  const discoveryCandidates = await resolveDiscoveryCandidatesForProduction(adminClient);

  const runUserPipeline = createUserPipelineExecutor({
    now,
    loadUserContext: (userId) => loadBackgroundUserContext(userId, adminClient),
    buildContext: (input) => buildWavjorIntelligenceContext(input),
    runSignal: (params) => runSignalEngine({ ...params, repository: signalRepository }),
    runRadar: (params) => runRadarEngine({ ...params, repository: radarRepository }),
    loadPersonalProfile: (userId) => loadPersonalRelevanceProfileForUser(userId, adminClient),
    discoveryCandidates,
    isDiscoveryEnabledForUser: (userId) =>
      isFeatureFlagEnabled({ key: USER_DISCOVERY_ROLLOUT_FLAG_KEY, userId, client: adminClient }),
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
