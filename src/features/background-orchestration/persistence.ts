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
import {
  createUserPipelineExecutor,
  type UserPipelineDependencies,
} from "@/features/background-orchestration/user-pipeline";
import { getAllBackgroundIntelligenceItemsForUser } from "@/features/background-intelligence/service";
import { materializeBackgroundIntelligenceNotifications } from "@/features/background-intelligence/notification-materialization";
import { createSupabaseBackgroundNotificationRepository } from "@/features/background-intelligence/notification-store";
import {
  loadBackgroundUserContext,
  resolveBootstrapSymbols,
  type BootstrapSymbolResolution,
} from "@/features/background-orchestration/user-context";
import { resolveSharedWatchUniverse } from "@/features/background-orchestration/shared-watch-universe";
import {
  listEligibleUserIdsForPeriodicEvaluation,
  type EligibleUsersPage,
} from "@/features/background-orchestration/eligible-users";
import {
  getLastSuccessfulUserEvaluationAt,
  listRecentlySucceededUserIds,
} from "@/features/background-orchestration/heartbeat";
import { createSupabaseMarketScannerRepository } from "@/features/market-scanner/repository";
import type { GlobalCandidateState } from "@/features/market-scanner/types";
import { loadPersonalRelevanceProfileForUser } from "@/features/personal-relevance/profile-service";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import {
  GLOBAL_MARKET_SCANNER_FLAG_KEY,
  MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY,
  USER_DISCOVERY_ROLLOUT_FLAG_KEY,
} from "@/features/feature-flags/keys";
import { createSupabaseShadowSetupStateRepository } from "@/features/master-brain/shadow/supabase-repository";
import { runShadowSetupStateGeneration } from "@/features/master-brain/shadow/setup-state-shadow-service";
import { resolveShadowMarketStateGenerationForProduction } from "@/features/background-orchestration/market-state-production";
import { resolveShadowAssetStateGenerationForProduction } from "@/features/background-orchestration/asset-state-production";
import { resolveOutcomeEvaluationInputsForProduction } from "@/features/background-orchestration/outcome-evaluation-source";
import { createSupabaseOutcomeEvaluationRepository } from "@/features/outcome-evaluation/repository";
import type { OutcomeEvaluationRepository } from "@/features/outcome-evaluation/in-memory-repository";
import type { EvaluateSituationInput } from "@/features/outcome-evaluation/service";
import {
  notifyRadarTransitions,
  createServiceRoleWriteRadarNotification,
} from "@/features/radar-notifications/service";
import { pairRadarTransitions } from "@/features/radar-notifications/pairing";
import { loadHumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import { runDecisionTracking } from "@/features/decision-tracking/service";
import { createSupabaseDecisionTrackingRepository } from "@/features/decision-tracking/repository";
import { runSmartAlerts } from "@/features/smart-alerts/service";
import { createSupabaseSmartAlertRepository } from "@/features/smart-alerts/repository";
import { loadSmartAlertPreferencesForUser } from "@/features/smart-alerts/persistence";
import { evaluateProtectionFreshness } from "@/features/background-orchestration/protection-freshness";
import type { OrchestrationJob } from "@/features/background-orchestration/types";
import type { ProtectionFreshnessExecutorResult } from "@/features/background-orchestration/runner";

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

/**
 * Master Brain Phase 3 §3.5/§3.7 — the shadow SetupState generation hook,
 * read ONCE per orchestration tick (this function is itself called once per
 * `runDueOrchestration` tick, same "read once, share across every
 * USER_EVALUATION job this tick processes" discipline as
 * `resolveDiscoveryCandidatesForProduction` above) and gated behind
 * `MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY`. OFF (the default — a missing
 * flag row evaluates to `false`) returns `undefined`, which
 * `createUserPipelineExecutor` treats exactly like every pre-Phase-3
 * test/caller: shadow generation is skipped entirely, zero behavior change,
 * zero repository construction, zero query. ON constructs the real
 * Supabase-backed repository (service-role for writes, same client for
 * reads — both tables are genuinely global) and reuses THIS run's own
 * `signalResult.signals` — no new provider/LLM call, no new I/O beyond the
 * shadow tables themselves.
 */
async function resolveShadowSetupStateGenerationForProduction(
  adminClient: ReturnType<typeof createAdminClient>,
): Promise<UserPipelineDependencies["runShadowSetupStateGeneration"]> {
  const enabled = await isFeatureFlagEnabled({
    key: MASTER_BRAIN_SHADOW_SETUP_STATE_FLAG_KEY,
    client: adminClient,
  });
  if (!enabled) return undefined;

  const shadowRepository = createSupabaseShadowSetupStateRepository({
    client: adminClient,
    adminClient,
  });
  return (params) => runShadowSetupStateGeneration({ ...params, repository: shadowRepository });
}

/**
 * Master Brain Phase 4.1 — resolved ONCE per GLOBAL_MARKET_SCAN tick
 * (called from `service.ts`'s `runDueOrchestration`, alongside
 * `getBackgroundUserPipeline` — never from a per-user path). Its own
 * `adminClient` construction is cheap (no I/O) and mirrors
 * `getBackgroundUserPipeline`'s exact pattern; the real gating happens
 * inside `resolveShadowMarketStateGenerationForProduction` itself
 * (`MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY`, default OFF).
 */
export async function getMarketStateShadowHookForProduction(): Promise<
  Awaited<ReturnType<typeof resolveShadowMarketStateGenerationForProduction>>
> {
  const adminClient = createAdminClient();
  return resolveShadowMarketStateGenerationForProduction(adminClient);
}

/**
 * Master Brain Phase 5.1 — resolved ONCE per GLOBAL_MARKET_SCAN tick,
 * mirroring `getMarketStateShadowHookForProduction()` exactly. The real
 * gating happens inside `resolveShadowAssetStateGenerationForProduction`
 * itself (`MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY`, default OFF).
 */
export async function getAssetStateShadowHookForProduction(): Promise<
  Awaited<ReturnType<typeof resolveShadowAssetStateGenerationForProduction>>
> {
  const adminClient = createAdminClient();
  return resolveShadowAssetStateGenerationForProduction(adminClient);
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
  const runShadowSetupStateGenerationForProduction =
    await resolveShadowSetupStateGenerationForProduction(adminClient);
  // Service-role client for BOTH read and write, same rationale as every
  // other repository construction in this file — no request-bound RLS
  // client exists in a background worker.
  const decisionTrackingRepository = createSupabaseDecisionTrackingRepository({
    client: adminClient,
    adminClient,
  });
  const smartAlertRepository = createSupabaseSmartAlertRepository(adminClient);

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
    // Position Protection & Decision Tracking V1 — sessionless production
    // wiring: the request-bound RLS client `loadHumanActionWiringContext`
    // normally takes doesn't exist in a background worker, so it gets the
    // same service-role client every other read in this file uses (the
    // function itself scopes every query by the explicit `userId` param,
    // exactly like `loadBackgroundUserContext` above).
    loadHumanActionContext: (userId) => loadHumanActionWiringContext(userId, adminClient),
    runDecisionTracking: (params) =>
      runDecisionTracking({ ...params, repository: decisionTrackingRepository }),
    // Smart Alerts V2 — same sessionless, service-role-only wiring as
    // decision tracking above.
    runSmartAlerts: async (params) => {
      const preferences = await loadSmartAlertPreferencesForUser(params.userId);
      return runSmartAlerts({ ...params, preferences, repository: smartAlertRepository });
    },
    // Master Brain Phase 3 §3.5/§3.7 — `undefined` when the shadow flag is
    // off (the default), which `user-pipeline.ts` treats exactly like every
    // pre-Phase-3 caller: entirely skipped, zero behavior change.
    runShadowSetupStateGeneration: runShadowSetupStateGenerationForProduction,
  });

  return async (params) => {
    const userId = params.job.userId;

    // Snapshot THIS user's situations exactly as persisted BEFORE this run
    // touches them — the real "previous state" `notifyRadarTransitions`
    // needs (see `radar-notifications/pairing.ts`'s own doc comment on why
    // a real pre-run read, not an in-memory flag, is what makes first-tick
    // deployment safe). Best-effort: a snapshot failure degrades to `[]`
    // (every situation this run then pairs with `previous: null`, which
    // `detectRadarTransitions` already treats as "nothing to notify" —
    // never blocks the pipeline itself).
    let previousSituations: Awaited<ReturnType<typeof radarRepository.listSituations>> = [];
    if (userId) {
      try {
        previousSituations = await radarRepository.listSituations(userId);
      } catch (error) {
        console.error(
          "[background-orchestration/persistence] pre-run Radar snapshot failed — transitions this run will show no previous state",
          error,
        );
      }
    }

    const result = await runUserPipeline(params);
    if (result.ok && userId) {
      try {
        const items = await getAllBackgroundIntelligenceItemsForUser(userId, {
          signalRepository,
          radarRepository,
        });
        await materializeBackgroundIntelligenceNotifications({
          repository: notificationRepository,
          userId,
          items,
        });
      } catch (error) {
        console.error(
          "[background-orchestration/persistence] Background Intelligence notification materialization failed — best-effort, never fails the pipeline run",
          error,
        );
      }

      // Radar-specific thesis-transition/action-change notifications
      // (`radar-notifications`) — a SEPARATE, more specific detection layer
      // from the generic Background Intelligence materialization above;
      // both write to the same `notifications` table via their own
      // independent dedup keys, so running both is never a double-send of
      // the same event. Best-effort, same discipline as above.
      try {
        const currentSituations = await radarRepository.listSituations(userId);
        const transitions = pairRadarTransitions(previousSituations, currentSituations);
        await notifyRadarTransitions({
          userId,
          transitions,
          writeNotification: createServiceRoleWriteRadarNotification(adminClient),
        });
      } catch (error) {
        // Radar Notifications Production Bugfix — structured, attributable
        // failure context (never a secret, never a full payload) for
        // whatever this outer layer can still see a failure from: the
        // pre-write stages (re-reading current situations, pairing).
        // Per-candidate write failures are already logged individually,
        // with more detail, inside `notifyRadarTransitions()` itself — this
        // catch only fires for something broader (e.g. the post-run
        // situations read itself failing).
        console.error(
          "[background-orchestration/persistence] Radar transition notification failed — best-effort, never fails the pipeline run",
          {
            stage: "pre-write",
            errorClass: error instanceof Error ? error.name : typeof error,
            errorMessage: error instanceof Error ? error.message : String(error),
            userId,
          },
        );
      }
    }
    return result;
  };
}

/**
 * Full Portfolio Protection V1 — production wiring for the protection
 * freshness check `runner.ts` calls only when a `USER_EVALUATION` job's
 * price-based gate alone would otherwise skip the heavy stages. ONE bounded
 * read — this user's own Decision Tracking snapshots
 * (`listSnapshotsForUser`, already bounded at `MAX_BOUNDED_ROWS`) — filtered
 * to `owned: true`. Deliberately does NOT re-load holdings/re-price via
 * `loadPersonalSummaryInputForUser` (that path calls `getQuotes()`, which
 * `ACQUIRE_CONTEXT` already called this same tick — reusing it here would
 * be a second, redundant provider call for data this check doesn't need).
 * A holding that owns no snapshot yet (brand new, never evaluated) is
 * already covered by the existing BOOTSTRAP trigger every holding-add
 * action fires — this check only needs to catch previously-evaluated
 * owned positions that have since gone quiet too long. Never a new store,
 * never a second evaluation — purely a read-only staleness comparison.
 * Fails closed to `{ stale: false }`: a read failure here must never
 * manufacture heavy work that wasn't otherwise warranted, and must never
 * block/retry the job (see `runner.ts`'s own try/catch around this call).
 */
export async function checkProtectionFreshnessForProduction(
  job: OrchestrationJob,
  now: string,
): Promise<ProtectionFreshnessExecutorResult> {
  if (!job.userId) return { stale: false, reasons: ["protection:no-user-scope"] };
  try {
    const adminClient = createAdminClient();
    const decisionTrackingRepository = createSupabaseDecisionTrackingRepository({
      client: adminClient,
      adminClient,
    });
    const snapshots = await decisionTrackingRepository.listSnapshotsForUser(job.userId);
    const ownedSnapshots = snapshots
      .filter((snapshot) => snapshot.owned)
      .map((snapshot) => ({ symbol: snapshot.symbol, observedAt: snapshot.observedAt }));
    if (ownedSnapshots.length === 0) {
      return { stale: false, reasons: ["protection:no-owned-decision-lineage-yet"] };
    }
    const ownedSymbols = ownedSnapshots.map((entry) => entry.symbol);
    const result = evaluateProtectionFreshness({ ownedSnapshots, ownedSymbols, evaluatedAt: now });
    return { stale: result.stale, reasons: result.reasons };
  } catch (error) {
    console.error(
      "[background-orchestration/persistence] checkProtectionFreshness failed — treating as fresh, never fabricating heavy work",
      error,
    );
    return { stale: false, reasons: ["protection:check-failed"] };
  }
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

/** Always-On Fix V1 — periodic scheduling's bounded, cursor-paginated eligible-user resolution. Service-role, same rationale as every other read in this file (no request-bound RLS client exists in a background worker). */
export async function resolveEligibleUsersForPeriodicEvaluationForProduction(
  params: { cursor?: string | null; limit?: number } = {},
): Promise<EligibleUsersPage> {
  const adminClient = createAdminClient();
  return listEligibleUserIdsForPeriodicEvaluation(adminClient, params);
}

/** Always-On Fix V1 — production wrapper for the periodic scheduler's recency-skip check (Phase 3). Service-role, same rationale as every other read in this file. */
export async function listRecentlySucceededUserIdsForProduction(
  userIds: string[],
  sinceIso: string,
): Promise<Set<string>> {
  const adminClient = createAdminClient();
  return listRecentlySucceededUserIds(userIds, sinceIso, adminClient);
}

/** Always-On Fix V1 — production wrapper for the per-user evaluation heartbeat read (Dashboard-facing, via `features/always-on-status`). Service-role, same rationale as every other read in this file — the caller is responsible for scoping this to the SESSION user's own id before exposing anything derived from it to the client (Phase 27). */
export async function getLastSuccessfulUserEvaluationAtForProduction(
  userId: string,
): Promise<string | null> {
  const adminClient = createAdminClient();
  return getLastSuccessfulUserEvaluationAt(userId, adminClient);
}

/** The daily `OUTCOME_EVALUATION` job's cross-user situation source — service-role, see `outcome-evaluation-source.ts`. */
export async function resolveOutcomeEvaluationSituationsForProduction(): Promise<
  EvaluateSituationInput[]
> {
  const adminClient = createAdminClient();
  return resolveOutcomeEvaluationInputsForProduction(adminClient);
}

/** Service-role client for BOTH read and write, same rationale as every other repository construction in this file — no request-bound RLS client exists in a background worker. */
export async function getOutcomeEvaluationRepositoryForProduction(): Promise<OutcomeEvaluationRepository> {
  const adminClient = createAdminClient();
  return createSupabaseOutcomeEvaluationRepository({ client: adminClient, adminClient });
}
