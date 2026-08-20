import "server-only";
import { getQuotes } from "@/lib/market-data";
import type { MarketStateShadowGenerationResult } from "@/features/master-brain/shadow/market-state-shadow-service";
import type { ShadowAssetStateGenerationResult } from "@/features/master-brain/shadow/asset-state-shadow-service";
import {
  buildSharedChange,
  buildUserEvaluationJobs,
  findAffectedUsers,
  changedSymbolsWarrantingFanout,
} from "@/features/background-orchestration/fanout";
import type { AffinityProvider } from "@/features/background-orchestration/fanout";
import {
  getAffinityProvider,
  getAssetStateShadowHookForProduction,
  getBackgroundUserPipeline,
  getMarketStateShadowHookForProduction,
  getOrchestrationRepository,
  resolveBootstrapSymbolsForUser,
  resolveSharedWatchUniverseForProduction,
  resolveGlobalScannerFlagForProduction,
  resolveOutcomeEvaluationSituationsForProduction,
  getOutcomeEvaluationRepositoryForProduction,
  resolveEligibleUsersForPeriodicEvaluationForProduction,
  listRecentlySucceededUserIdsForProduction,
  checkProtectionFreshnessForProduction,
} from "@/features/background-orchestration/persistence";
import { checkNewsRelevanceForSymbols } from "@/features/background-orchestration/news-relevance-check";
import { PERIODIC_USER_EVALUATION_BUCKET_MINUTES } from "@/features/background-orchestration/idempotency";
import type { EligibleUsersPage } from "@/features/background-orchestration/eligible-users";
import type { BootstrapSymbolResolution } from "@/features/background-orchestration/user-context";
import { isValidUserId } from "@/features/personal-intelligence/sessionless";
import { computePriority } from "@/features/background-orchestration/priority";
import {
  executeOrchestrationJob,
  type OrchestrationStageExecutors,
  type UserPipelineResult,
  type GlobalMarketScanExecutorResult,
  type OutcomeEvaluationExecutorResult,
  type ExecuteJobResult,
} from "@/features/background-orchestration/runner";
import {
  buildSharedCheapWatchJob,
  buildUserBootstrapJob,
  buildPeriodicUserEvaluationJob,
  buildGlobalMarketScanJob,
  buildOutcomeEvaluationJob,
  selectDueJobs,
  DEFAULT_DUE_JOB_LIMIT,
} from "@/features/background-orchestration/scheduler-policy";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type {
  CheapWatchEntry,
  CheapWatchOutcome,
  OrchestrationJob,
} from "@/features/background-orchestration/types";
import { runMarketScanner } from "@/features/market-scanner/service";
import { getMarketUniverseCandidatesWithCryptoDiscovery } from "@/features/market-scanner/universe";
import { createCryptoFetchCycleMetrics } from "@/lib/market-data";
import {
  runOutcomeEvaluation as runOutcomeEvaluationEngine,
  type EvaluateSituationInput,
} from "@/features/outcome-evaluation/service";

/**
 * Background Orchestration V1 — the server-only transport surface future
 * runtime adapters (Vercel Cron, a queue worker, an internal API route)
 * call. Nothing here imports a scheduling vendor, React, or a browser API;
 * the adapters own triggering, this module owns the typed entry points.
 *
 * Provider behavior: the ONLY code path that can reach an external
 * provider is `acquireContext`, which reuses the existing `getQuotes()`
 * shared cache (in-memory + Next Data Cache) — worst case one quote batch
 * per job for the job's own symbols, exactly the same path the app already
 * uses. Cheap watch, fanout, scheduling, and retries add ZERO provider
 * calls, ZERO Research calls, ZERO LLM calls.
 *
 * User pipeline wiring (Background User Pipeline Wiring phase): the heavy
 * per-user pipeline (Intelligence/Fusion → Signal → Radar with a real
 * user's holdings) is now GENUINELY WIRED — `runDueOrchestration`'s
 * default executors include the sessionless, service-role
 * `getBackgroundUserPipeline()` executor (`user-pipeline.ts`), so
 * fanned-out user jobs enqueue PENDING and actually execute. The
 * `not-wired:user-pipeline` failure remains only for callers that
 * construct executors WITHOUT a user pipeline (an honest state, never a
 * fabricated result). Two trigger paths exist: CHANGE_DRIVEN (shared
 * fanout) and BOOTSTRAP (`scheduleUserBootstrapEvaluation` below — user
 * context changed, meaningful-change gating bypassed without fabricating a
 * market change).
 *
 * Dashboard path (documented for the next phases): once user pipelines run
 * in the background, `signal_states`, `radar_situations`, and the
 * intelligence outputs they persist become the PREPARED state a Dashboard
 * request reads directly — replacing today's synchronous
 * `buildWavjorIntelligenceContext()` call chain on page load.
 *
 * Shared Cheap Watch activation: `scheduleSharedCheapWatchFromTrackedUniverse()`
 * is the third trigger path (alongside CHANGE_DRIVEN fanout and BOOTSTRAP) —
 * wired into `trigger.ts`'s `runOrchestrationTrigger()` so the real HTTP
 * scheduler now keeps a genuine "did anything meaningful move?" watch
 * running over whatever the real tracked-symbol universe currently is,
 * autonomously, without any user action.
 */

export type ScheduleSharedCheapWatchResult = {
  jobId: string | null;
  enqueued: boolean;
  reason: string;
};

export async function scheduleSharedCheapWatch(params: {
  symbols: string[];
  evaluatedAt?: string;
  priority?: number;
  repository?: OrchestrationRepository;
}): Promise<ScheduleSharedCheapWatchResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  const job = buildSharedCheapWatchJob({
    symbols: params.symbols,
    evaluatedAt,
    priority: params.priority,
  });
  if (!job) return { jobId: null, enqueued: false, reason: "invalid-schedule-input" };
  try {
    const repository = params.repository ?? (await getOrchestrationRepository());
    const { enqueued } = await repository.enqueueJob(job);
    return {
      jobId: job.jobId,
      enqueued,
      reason: enqueued ? "enqueued" : "duplicate-idempotency-key",
    };
  } catch (error) {
    console.error("[background-orchestration/service] scheduling failed", error);
    return { jobId: job.jobId, enqueued: false, reason: "repository-unavailable" };
  }
}

export type ScheduleSharedCheapWatchFromUniverseResult = ScheduleSharedCheapWatchResult & {
  /** How many symbols the resolved universe actually contained — 0 whenever `reason` is `no-tracked-symbols`/`universe-unavailable`, never a fabricated count. */
  symbolCount: number;
};

/**
 * Shared Cheap Watch activation — composes the new, bounded universe
 * resolver with the EXISTING, unmodified `scheduleSharedCheapWatch()`.
 * This is the ONLY new scheduling decision this phase adds: "watch
 * whatever the real tracked-symbol universe currently is." Everything
 * downstream (dedup, claim/lease, cheap-watch classification, fanout,
 * Signal/Radar) is 100% reused, unchanged.
 *
 * Never throws: a universe-resolution failure (real infrastructure
 * outage) or a genuinely empty universe (no one tracks anything yet) both
 * degrade to an honest non-enqueued result — never a fabricated symbol
 * list, never a blocked caller. `scheduleSharedCheapWatch()`'s own
 * idempotency key (bucketed every `JOB_BUCKET_MINUTES.SHARED_CHEAP_WATCH`
 * = 15 minutes) means calling this on every 5-minute trigger tick already
 * collapses to one real job per 15-minute window for free — no new
 * cadence-tracking logic needed.
 */
export async function scheduleSharedCheapWatchFromTrackedUniverse(params: {
  evaluatedAt?: string;
  repository?: OrchestrationRepository;
  /** Injectable for tests; defaults to the service-role universe resolution. */
  resolveUniverse?: () => Promise<string[]>;
}): Promise<ScheduleSharedCheapWatchFromUniverseResult> {
  let symbols: string[];
  try {
    const resolve = params.resolveUniverse ?? resolveSharedWatchUniverseForProduction;
    symbols = await resolve();
  } catch (error) {
    console.error(
      "[background-orchestration/service] shared watch universe resolution failed",
      error,
    );
    return { jobId: null, enqueued: false, reason: "universe-unavailable", symbolCount: 0 };
  }
  if (symbols.length === 0) {
    return { jobId: null, enqueued: false, reason: "no-tracked-symbols", symbolCount: 0 };
  }

  const result = await scheduleSharedCheapWatch({
    symbols,
    evaluatedAt: params.evaluatedAt,
    repository: params.repository,
  });
  return { ...result, symbolCount: symbols.length };
}

/**
 * Global Market Scanner activation (Final Production Wiring Phase) — the
 * simplest of the three trigger paths: unlike `scheduleSharedCheapWatchFromTrackedUniverse`,
 * there is no universe to resolve up front (the scanner discovers its own
 * universe internally — `market-scanner/universe.ts`), so this is a direct
 * `buildGlobalMarketScanJob()` + enqueue. `scheduleGlobalMarketScan`'s own
 * idempotency key buckets every `JOB_BUCKET_MINUTES.GLOBAL_MARKET_SCAN` (20
 * minutes) — calling this on every 5-minute trigger tick, exactly like the
 * shared-watch activation, collapses to one real scan every 20-minute
 * window for free, independent of `SHARED_CHEAP_WATCH`'s own 15-minute
 * cadence.
 *
 * Staged rollout gate (Phase 10): gated by the `global_market_scanner`
 * feature flag, checked ONCE per call (a purely global, non-per-user
 * concern — the scanner either runs this tick or it doesn't; there is no
 * per-cohort variant of "what the market did"). Stage 0 (flag off/missing,
 * the honest default until an operator creates the row) never enqueues the
 * job at all. Separate and structurally independent from
 * `market_intelligence_v2_discovery` (Phase 11), which gates PER-USER
 * discovery fan-out — the scanner computing global truth and a given user
 * receiving it are two different decisions.
 */
export async function scheduleGlobalMarketScan(params: {
  evaluatedAt?: string;
  priority?: number;
  repository?: OrchestrationRepository;
  /** Injectable for tests; defaults to the real, service-role-backed `global_market_scanner` flag check. */
  isScannerEnabled?: () => Promise<boolean>;
}): Promise<ScheduleSharedCheapWatchResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();

  const isScannerEnabled = params.isScannerEnabled ?? resolveGlobalScannerFlagForProduction;
  let enabled: boolean;
  try {
    enabled = await isScannerEnabled();
  } catch (error) {
    console.error(
      "[background-orchestration/service] global scanner flag check failed — defaulting to disabled",
      error,
    );
    enabled = false;
  }
  if (!enabled) return { jobId: null, enqueued: false, reason: "feature-disabled" };

  const job = buildGlobalMarketScanJob({ evaluatedAt, priority: params.priority });
  if (!job) return { jobId: null, enqueued: false, reason: "invalid-schedule-input" };
  try {
    const repository = params.repository ?? (await getOrchestrationRepository());
    const { enqueued } = await repository.enqueueJob(job);
    return {
      jobId: job.jobId,
      enqueued,
      reason: enqueued ? "enqueued" : "duplicate-idempotency-key",
    };
  } catch (error) {
    console.error("[background-orchestration/service] global scan scheduling failed", error);
    return { jobId: job.jobId, enqueued: false, reason: "repository-unavailable" };
  }
}

/**
 * Outcome Evaluation activation (Final Production Wiring Phase) — the
 * fourth trigger path, structurally identical to `scheduleGlobalMarketScan`
 * minus the feature-flag gate: Outcome Evaluation is read-only measurement
 * over already-persisted facts (never mutates a threshold, never affects
 * what a user sees), so it carries no rollout risk and is always on once
 * wired. `scheduleOutcomeEvaluation`'s own idempotency key buckets every
 * `JOB_BUCKET_MINUTES.OUTCOME_EVALUATION` (24 hours) — calling this on
 * every 5-minute trigger tick, exactly like the other three paths,
 * collapses to one real sweep per day for free.
 */
export async function scheduleOutcomeEvaluation(params: {
  evaluatedAt?: string;
  priority?: number;
  repository?: OrchestrationRepository;
}): Promise<ScheduleSharedCheapWatchResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  const job = buildOutcomeEvaluationJob({ evaluatedAt, priority: params.priority });
  if (!job) return { jobId: null, enqueued: false, reason: "invalid-schedule-input" };
  try {
    const repository = params.repository ?? (await getOrchestrationRepository());
    const { enqueued } = await repository.enqueueJob(job);
    return {
      jobId: job.jobId,
      enqueued,
      reason: enqueued ? "enqueued" : "duplicate-idempotency-key",
    };
  } catch (error) {
    console.error("[background-orchestration/service] outcome evaluation scheduling failed", error);
    return { jobId: job.jobId, enqueued: false, reason: "repository-unavailable" };
  }
}

export type ScheduleUserBootstrapResult = {
  jobId: string | null;
  scheduled: boolean;
  reason: string;
};

/**
 * Background User Pipeline Wiring — the clean scheduling API future
 * user-context mutation hooks (onboarding completion, holding added,
 * watchlist changed, ...) call to request an initial/refreshed prepared
 * Signal/Radar state for ONE user. Deliberately NOT yet called from any
 * UI/database mutation path (that wiring is a later phase) — this is the
 * transport-agnostic entry point those hooks will use.
 *
 * Semantics:
 * - validates the target userId and confirms the user actually exists
 *   (deterministic `user-not-found`, never an endlessly-retrying job);
 * - derives the symbol set server-side from the user's own rows (cheap,
 *   symbols-only — no quotes at schedule time); empty is valid;
 * - enqueues a BOOTSTRAP `USER_EVALUATION` job that bypasses the
 *   meaningful-market-change gate WITHOUT fabricating a market change or
 *   any notification eligibility;
 * - idempotent: repeated calls in the same evaluation bucket collapse
 *   onto one job (`duplicate-idempotency-key`), so mutation bursts cannot
 *   spam duplicate lifecycle history.
 */
export async function scheduleUserBootstrapEvaluation(params: {
  userId: string;
  evaluatedAt?: string;
  reasonCodes?: string[];
  repository?: OrchestrationRepository;
  /** Injectable for tests; defaults to the service-role symbol resolution. */
  resolveSymbols?: (userId: string) => Promise<BootstrapSymbolResolution>;
}): Promise<ScheduleUserBootstrapResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  if (!isValidUserId(params.userId)) {
    return { jobId: null, scheduled: false, reason: "invalid-user-id" };
  }

  let resolution: BootstrapSymbolResolution;
  try {
    const resolve = params.resolveSymbols ?? resolveBootstrapSymbolsForUser;
    resolution = await resolve(params.userId);
  } catch (error) {
    console.error("[background-orchestration/service] bootstrap symbol resolution failed", error);
    return { jobId: null, scheduled: false, reason: "user-directory-unavailable" };
  }
  if (!resolution.ok) return { jobId: null, scheduled: false, reason: resolution.reason };

  const job = buildUserBootstrapJob({
    userId: params.userId,
    symbols: resolution.symbols,
    evaluatedAt,
    reasonCodes: params.reasonCodes,
  });
  if (!job) return { jobId: null, scheduled: false, reason: "invalid-schedule-input" };

  try {
    const repository = params.repository ?? (await getOrchestrationRepository());
    const { enqueued } = await repository.enqueueJob(job);
    return {
      jobId: job.jobId,
      scheduled: enqueued,
      reason: enqueued ? "scheduled" : "duplicate-idempotency-key",
    };
  } catch (error) {
    console.error("[background-orchestration/service] bootstrap scheduling failed", error);
    return { jobId: job.jobId, scheduled: false, reason: "repository-unavailable" };
  }
}

/**
 * Compact, non-sensitive operational summary — counts only, never userIds
 * (Phase 21/27: this is the shape a caller may safely log or expose to an
 * admin surface, never to a per-user client response).
 */
export type SchedulePeriodicUserEvaluationResult = {
  eligibleUsers: number;
  skippedRecent: number;
  enqueued: number;
  failed: number;
};

/**
 * Always-On Fix V1 — the durable evaluation heartbeat's scheduling entry
 * point. THIRD trigger path alongside CHANGE_DRIVEN fanout and BOOTSTRAP,
 * wired into `trigger.ts` next to the other three `schedule*` calls.
 *
 * Chosen cadence: 10 minutes (`PERIODIC_USER_EVALUATION_BUCKET_MINUTES`,
 * `idempotency.ts`) — inside the product's stated 5-10 minute target range,
 * chosen over a flat 5 minutes because: (a) the Always-On audit found only
 * a handful of active production users today, so even 10 minutes is a
 * material improvement over the current change-only model's observed
 * up-to-9-hour gaps; (b) `ACQUIRE_CONTEXT` reuses `getQuotes()`'s shared
 * cache, and the existing Next Data Cache revalidate window is itself
 * 10-minute-scale (`FMP_REVALIDATE_SECONDS`), so 5-minute polling would
 * mostly re-read the same cached quotes rather than buying real freshness;
 * (c) event-triggered evaluation (`SHARED_CHEAP_WATCH` fanout, ~15-minute
 * cadence) remains the fast path for anything actually urgent — periodic is
 * the safety-net heartbeat, not the primary detection mechanism.
 *
 * Recency skip (Phase 3): before enqueueing, users who ALREADY have a
 * `SUCCEEDED USER_EVALUATION` (any trigger reason — change-driven,
 * bootstrap, or a prior periodic tick) within the last half-cadence window
 * are skipped — a change-driven fanout that just evaluated a user moments
 * ago makes an immediate periodic tick for that same user pure waste, not
 * a correctness requirement. Skipping never fabricates a success: it
 * simply declines to enqueue a REDUNDANT real check, distinct from
 * `SKIPPED_BECAUSE_RECENT` never being reported as `SUCCESSFUL_EVALUATION`
 * (this function's own return shape keeps `skippedRecent` and `enqueued`
 * as separate counts, never conflated).
 *
 * Bounded fan-out (Phase 5): one page of eligible users per tick
 * (`PERIODIC_EVALUATION_BATCH_LIMIT`, `eligible-users.ts`) — never an
 * unbounded loop. A single eligible user's symbol-resolution or enqueue
 * failure is caught and counted in `failed`, never blocking the rest of
 * the batch (same "one user's failure never blocks others" discipline as
 * `fanOutSharedChange`).
 */
export async function schedulePeriodicUserEvaluation(params: {
  evaluatedAt?: string;
  repository?: OrchestrationRepository;
  /** Injectable for tests; defaults to the service-role eligible-user resolution. */
  resolveEligibleUsers?: (params: {
    cursor?: string | null;
    limit?: number;
  }) => Promise<EligibleUsersPage>;
  /** Injectable for tests; defaults to the service-role recency check. */
  resolveRecentlySucceeded?: (userIds: string[], sinceIso: string) => Promise<Set<string>>;
  /** Injectable for tests; defaults to the service-role symbol resolution (same resolver bootstrap uses). */
  resolveSymbols?: (userId: string) => Promise<{ ok: boolean; symbols?: string[] }>;
}): Promise<SchedulePeriodicUserEvaluationResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  const resolveEligibleUsers =
    params.resolveEligibleUsers ?? resolveEligibleUsersForPeriodicEvaluationForProduction;
  const resolveRecentlySucceeded =
    params.resolveRecentlySucceeded ?? listRecentlySucceededUserIdsForProduction;
  const resolveSymbols = params.resolveSymbols ?? resolveBootstrapSymbolsForUser;

  let page: EligibleUsersPage;
  try {
    page = await resolveEligibleUsers({});
  } catch (error) {
    console.error(
      "[background-orchestration/service] periodic eligibility resolution failed",
      error,
    );
    return { eligibleUsers: 0, skippedRecent: 0, enqueued: 0, failed: 0 };
  }
  if (page.userIds.length === 0) {
    return { eligibleUsers: 0, skippedRecent: 0, enqueued: 0, failed: 0 };
  }

  const halfCadenceMs = (PERIODIC_USER_EVALUATION_BUCKET_MINUTES / 2) * 60 * 1000;
  const sinceIso = new Date(Date.parse(evaluatedAt) - halfCadenceMs).toISOString();
  let recentlySucceeded: Set<string>;
  try {
    recentlySucceeded = await resolveRecentlySucceeded(page.userIds, sinceIso);
  } catch (error) {
    console.error(
      "[background-orchestration/service] periodic recency check failed — proceeding without skipping",
      error,
    );
    recentlySucceeded = new Set();
  }

  let enqueued = 0;
  let failed = 0;
  try {
    const repository = params.repository ?? (await getOrchestrationRepository());
    for (const userId of page.userIds) {
      if (recentlySucceeded.has(userId)) continue;
      try {
        const resolution = await resolveSymbols(userId);
        if (!resolution.ok) continue; // user-not-found/invalid — same honest skip bootstrap uses, not a failure to count
        const job = buildPeriodicUserEvaluationJob({
          userId,
          symbols: resolution.symbols ?? [],
          evaluatedAt,
        });
        if (!job) continue;
        const { enqueued: didEnqueue } = await repository.enqueueJob(job);
        if (didEnqueue) enqueued += 1;
      } catch (error) {
        failed += 1;
        console.error(
          "[background-orchestration/service] periodic scheduling failed for one user — continuing with the rest of the batch",
          error,
        );
      }
    }
  } catch (error) {
    console.error(
      "[background-orchestration/service] periodic scheduling repository unavailable",
      error,
    );
    return {
      eligibleUsers: page.userIds.length,
      skippedRecent: recentlySucceeded.size,
      enqueued,
      failed,
    };
  }

  return {
    eligibleUsers: page.userIds.length,
    skippedRecent: recentlySucceeded.size,
    enqueued,
    failed,
  };
}

/**
 * Runtime Trigger + Bootstrap Hooks phase — the one call site every
 * trusted mutation action (onboarding completion, portfolio creation,
 * holding add/edit/remove/sell, watchlist add/remove) uses to request a
 * bootstrap evaluation after their own write succeeds. NEVER throws —
 * mutation success must never be undone by a scheduling hiccup — and
 * NEVER blocks meaningfully long (this only enqueues a job row; the heavy
 * pipeline itself runs later, out of request scope, via the runtime
 * trigger). `reasonCode` is observability-only (which mutation triggered
 * this) and never affects job identity/dedup.
 */
export async function triggerUserContextBootstrap(params: {
  userId: string;
  reasonCode: string;
}): Promise<void> {
  try {
    const result = await scheduleUserBootstrapEvaluation({
      userId: params.userId,
      reasonCodes: [`schedule:user-bootstrap:${params.reasonCode}`],
    });
    if (!result.scheduled && result.reason !== "duplicate-idempotency-key") {
      console.error("[background-orchestration/service] bootstrap trigger not scheduled", {
        reasonCode: params.reasonCode,
        reason: result.reason,
      });
    }
  } catch (error) {
    console.error("[background-orchestration/service] bootstrap trigger threw", {
      reasonCode: params.reasonCode,
      error,
    });
  }
}

export function createProductionExecutors(options: {
  repository: OrchestrationRepository;
  affinityProvider: AffinityProvider;
  /** The sessionless per-user heavy pipeline (`user-pipeline.ts`) — wired by default in `runDueOrchestration`. When absent (a caller building executors directly without one), fanned-out user jobs are enqueued DEFERRED and a claimed user job fails honestly (`not-wired:user-pipeline`). */
  userPipeline?: (params: {
    job: OrchestrationJob;
    outcome: CheapWatchOutcome | null;
  }) => Promise<UserPipelineResult>;
  /** Full Portfolio Protection V1 — injectable for tests; defaults to `checkProtectionFreshnessForProduction`. Absent in a test that doesn't inject it → the runner's own `stale: false` default (zero behavior change). */
  checkProtectionFreshness?: (
    job: OrchestrationJob,
  ) => Promise<{ stale: boolean; reasons: string[] }>;
  /** Ultimate Pass Part 5 §10-14 — injectable for tests; defaults to `checkNewsRelevanceForSymbols`. Absent in a test that doesn't inject it → the runner's own `relevant: false` default (zero behavior change). */
  checkNewsRelevance?: (params: {
    job: OrchestrationJob;
    previousSnapshotCapturedAt: string | null;
  }) => Promise<{ relevant: boolean; reasons: string[] }>;
  /** Injectable for tests; defaults to the real, service-role-backed cross-user read (`outcome-evaluation-source.ts`). */
  resolveOutcomeEvaluationSituations?: () => Promise<EvaluateSituationInput[]>;
  /** Injectable for tests; defaults to the real, service-role-backed `outcome_evaluations` repository. */
  resolveOutcomeEvaluationRepository?: () => Promise<
    Awaited<ReturnType<typeof getOutcomeEvaluationRepositoryForProduction>>
  >;
  /**
   * Master Brain Phase 4.1 — optional, best-effort MarketState shadow
   * generation, resolved once per tick by `persistence.ts`
   * (`resolveShadowMarketStateGenerationForProduction`, flag-gated).
   * Absent (the default, and every existing test's behavior) → the
   * GLOBAL_MARKET_SCAN executor below simply never calls it — zero
   * behavior change, mirrors `userPipeline`'s own optional-dependency
   * discipline exactly.
   */
  runShadowMarketStateGeneration?: (params: {
    now: string;
  }) => Promise<MarketStateShadowGenerationResult>;
  /**
   * Master Brain Phase 5.1 — optional, best-effort AssetState shadow
   * generation, resolved once per tick by `persistence.ts`
   * (`resolveShadowAssetStateGenerationForProduction`, flag-gated). Absent
   * (the default, and every existing test's behavior) → the
   * GLOBAL_MARKET_SCAN executor below simply never calls it — zero
   * behavior change, mirrors `runShadowMarketStateGeneration`'s own
   * optional-dependency discipline exactly.
   */
  runShadowAssetStateGeneration?: (params: { now: string }) => Promise<
    ShadowAssetStateGenerationResult & {
      universeEligibleBeforeCap: number;
      universeExcludedByCap: number;
    }
  >;
  now: string;
}): OrchestrationStageExecutors {
  const {
    repository,
    affinityProvider,
    userPipeline,
    now,
    runShadowMarketStateGeneration,
    runShadowAssetStateGeneration,
  } = options;
  const checkProtectionFreshness = options.checkProtectionFreshness;
  const checkNewsRelevance = options.checkNewsRelevance;
  const resolveOutcomeEvaluationSituations =
    options.resolveOutcomeEvaluationSituations ?? resolveOutcomeEvaluationSituationsForProduction;
  const resolveOutcomeEvaluationRepository =
    options.resolveOutcomeEvaluationRepository ?? getOutcomeEvaluationRepositoryForProduction;

  return {
    async acquireContext(job) {
      try {
        const quotes = await getQuotes(job.symbols);
        const entries: CheapWatchEntry[] = [];
        for (const symbol of job.symbols) {
          const quote = quotes.get(symbol);
          if (!quote) continue; // missing → cheap watch reports DATA_UNAVAILABLE honestly
          entries.push({
            symbol: quote.symbol.toUpperCase(),
            price: quote.price,
            changePercent: quote.changePercent,
            observedAt: now,
            isSimulated: quote.isSimulated,
          });
        }
        return {
          ok: true,
          entries,
          activeState: null,
          providerStageCalled: true,
          reusedUpstreamResult: false,
        };
      } catch {
        return {
          ok: false,
          failure: { classification: "RETRYABLE", reasonCode: "provider-unavailable:quotes" },
        };
      }
    },

    async fanOutSharedChange({ outcome }) {
      const sharedChange = buildSharedChange(outcome, now);
      if (!sharedChange) {
        return {
          ok: false,
          failure: { classification: "NON_RETRYABLE", reasonCode: "invalid-input:shared-change" },
        };
      }
      const changedSymbols = changedSymbolsWarrantingFanout(outcome);
      if (changedSymbols.length === 0) {
        return { ok: true, counts: { usersAffected: 0, jobsEnqueued: 0 } };
      }
      const affinities = await affinityProvider.listAffinitiesForSymbols(changedSymbols);
      const affectedUsers = findAffectedUsers(changedSymbols, affinities);
      const { priority } = computePriority(outcome.overallClass, null);
      const jobs = buildUserEvaluationJobs({
        sharedChange,
        outcome,
        affectedUsers,
        evaluatedAt: now,
        priority,
        status: userPipeline ? "PENDING" : "DEFERRED",
      });
      let jobsEnqueued = 0;
      for (const userJob of jobs) {
        const { enqueued } = await repository.enqueueJob(userJob);
        if (enqueued) jobsEnqueued += 1;
      }
      return {
        ok: true,
        counts: { usersAffected: affectedUsers.length, jobsEnqueued },
      };
    },

    async runUserPipeline({ job, outcome }) {
      if (!userPipeline) {
        return {
          ok: false,
          failure: { classification: "NON_RETRYABLE", reasonCode: "not-wired:user-pipeline" },
        };
      }
      return userPipeline({ job, outcome });
    },

    async checkProtectionFreshness(job) {
      if (!checkProtectionFreshness) return { stale: false, reasons: ["protection:not-wired"] };
      return checkProtectionFreshness(job);
    },

    async checkNewsRelevance(params) {
      if (!checkNewsRelevance) return { relevant: false, reasons: ["news-relevance:not-wired"] };
      return checkNewsRelevance(params);
    },

    async runGlobalMarketScan(): Promise<GlobalMarketScanExecutorResult> {
      // `runMarketScanner()` resolves its own Supabase-backed repository
      // internally (getMarketScannerRepository()) — no injection needed
      // here, mirroring how `acquireContext` reuses the existing shared
      // `getQuotes()` cache rather than taking its own client. A genuine
      // throw here (universe/cheap-pulse/enrichment I/O failure — the only
      // stages of `runMarketScanner` NOT already wrapped in its own
      // fail-closed try/catch) is the ONLY thing that fails this job
      // closed; an honestly-empty scan (zero qualifying candidates, or
      // `persisted: false` from a degraded store) is still `ok: true` with
      // truthful counts — it is not a failure to find nothing.
      try {
        // Crypto Coverage Instrumentation — real per-cycle TIER 2
        // ATTEMPT/FIRST-PASS/RETRY/FINAL numbers, mutated in place by
        // `getCryptoQuotesForSymbols` during the fetch below and flattened
        // into this run's `counts` afterward (`Record<string, number>` has
        // no room for a nested object). Closing over one shared object
        // across this single scan's crypto fetch is safe — `runGlobalMarketScan`
        // never runs two scans concurrently for the same job.
        const cryptoMetrics = createCryptoFetchCycleMetrics();
        const result = await runMarketScanner({
          evaluatedAt: now,
          // Radar Crypto Coverage Expansion — adds TIER 2 rotating crypto
          // discovery on top of the existing universe (TIER 1 crypto +
          // us-stock/etf/commodity/bist), additive and bounded — see
          // `getMarketUniverseCandidatesWithCryptoDiscovery`'s own doc
          // comment for why this isn't folded into the default fetcher.
          fetchUniverse: () => getMarketUniverseCandidatesWithCryptoDiscovery(now, cryptoMetrics),
        });
        const cryptoFailureCounts = Object.fromEntries(
          Object.entries(cryptoMetrics.failuresByCategory).map(([category, count]) => [
            `cryptoTier2Failure_${category}`,
            count,
          ]),
        );

        // Master Brain Phase 4.1 — best-effort, isolated in its own
        // try/catch (on top of the hook's own internal isolation in
        // `market-state-production.ts`): a MarketState shadow failure must
        // never fail this job or affect `result`/`counts` above, which are
        // already final by this point. Absent (flag off, the default) →
        // this block never runs at all.
        let marketStateShadowCounts: Record<string, number> = {};
        if (runShadowMarketStateGeneration) {
          try {
            const shadowResult = await runShadowMarketStateGeneration({ now });
            marketStateShadowCounts = {
              marketStateShadowAttempted: shadowResult.attempted,
              marketStateShadowProcessed: shadowResult.processed ? 1 : 0,
              marketStateShadowMaterial: shadowResult.material ? 1 : 0,
              marketStateShadowStaleWriteRejected: shadowResult.staleWriteRejected ? 1 : 0,
              marketStateShadowPersistenceFailure: shadowResult.persistenceFailure ? 1 : 0,
            };
          } catch (error) {
            console.error(
              "[background-orchestration/service] MarketState shadow generation failed — isolated, does not affect the global market scan result",
              error,
            );
            marketStateShadowCounts = { marketStateShadowUncaughtFailure: 1 };
          }
        }

        // Master Brain Phase 5.1 — best-effort, isolated in its own
        // try/catch (on top of the hook's own internal isolation in
        // `asset-state-production.ts`): an AssetState shadow failure must
        // never fail this job or affect `result`/`counts` above. Absent
        // (flag off, the default) → this block never runs at all.
        let assetStateShadowCounts: Record<string, number> = {};
        if (runShadowAssetStateGeneration) {
          try {
            const shadowResult = await runShadowAssetStateGeneration({ now });
            assetStateShadowCounts = {
              assetStateShadowAttempted: shadowResult.attempted,
              assetStateShadowProduced: shadowResult.produced,
              assetStateShadowProcessed: shadowResult.processed,
              assetStateShadowMaterialTransitions: shadowResult.materialTransitions,
              assetStateShadowNonMaterialEvaluations: shadowResult.nonMaterialEvaluations,
              assetStateShadowStaleWriteRejections: shadowResult.staleWriteRejections,
              assetStateShadowEngineFailures: shadowResult.engineFailures,
              assetStateShadowPersistenceFailures: shadowResult.persistenceFailures,
              assetStateUniverseEligibleBeforeCap: shadowResult.universeEligibleBeforeCap,
              assetStateUniverseExcludedByCap: shadowResult.universeExcludedByCap,
            };
          } catch (error) {
            console.error(
              "[background-orchestration/service] AssetState shadow generation failed — isolated, does not affect the global market scan result",
              error,
            );
            assetStateShadowCounts = { assetStateShadowUncaughtFailure: 1 };
          }
        }

        return {
          ok: true,
          counts: {
            universeSize: result.universeSize,
            filteredCount: result.filteredCount,
            enrichedCount: result.enrichedCount,
            candidatesPersisted: result.persisted ? result.candidates.length : 0,
            cryptoTier2Attempted: cryptoMetrics.attempted,
            cryptoTier2FirstPassSuccess: cryptoMetrics.firstPassSuccess,
            cryptoTier2RetryRecovered: cryptoMetrics.retryRecovered,
            cryptoTier2FinalFailure: cryptoMetrics.finalFailure,
            ...cryptoFailureCounts,
            ...marketStateShadowCounts,
            ...assetStateShadowCounts,
          },
        };
      } catch (error) {
        console.error(
          "[background-orchestration/service] global market scan failed — fail closed",
          error,
        );
        return {
          ok: false,
          failure: { classification: "RETRYABLE", reasonCode: "provider-unavailable:scanner" },
        };
      }
    },

    async runOutcomeEvaluation(): Promise<OutcomeEvaluationExecutorResult> {
      // A genuine throw while gathering situations (cross-user
      // `radar_situations` read) or while the engine itself runs fails this
      // job closed/retryable — never a fabricated "nothing to evaluate."
      // `runOutcomeEvaluationEngine`'s OWN persistence stage already
      // degrades to `persisted: false` + a warning on a write failure
      // (never throws for that), so a `persisted: false` result here is
      // still `ok: true` with an honest warning surfaced in counts, not a
      // retryable failure — the measurement itself succeeded; only the
      // durable write didn't.
      try {
        const situations = await resolveOutcomeEvaluationSituations();
        if (situations.length === 0) {
          return { ok: true, counts: { situationsEvaluated: 0, persisted: 0 } };
        }
        const outcomeRepository = await resolveOutcomeEvaluationRepository();
        const result = await runOutcomeEvaluationEngine({
          situations,
          now,
          repository: outcomeRepository,
        });
        return {
          ok: true,
          counts: {
            situationsEvaluated: result.evaluations.length,
            persisted: result.persisted ? result.evaluations.length : 0,
            resolved: result.evaluations.filter((e) => e.status === "RESOLVED").length,
            pending: result.evaluations.filter((e) => e.status === "PENDING").length,
          },
        };
      } catch (error) {
        console.error(
          "[background-orchestration/service] outcome evaluation failed — fail closed",
          error,
        );
        return {
          ok: false,
          failure: {
            classification: "RETRYABLE",
            reasonCode: "provider-unavailable:outcome-evaluation",
          },
        };
      }
    },
  };
}

export type RunDueOrchestrationResult = {
  evaluatedAt: string;
  dueJobs: number;
  results: ExecuteJobResult[];
  warnings: string[];
};

/** One scheduling tick: select a bounded batch of due jobs (priority-ordered) and execute them sequentially. Runtime adapters call this — it is the entire "worker loop" surface. */
export async function runDueOrchestration(params: {
  workerId: string;
  now?: string;
  limit?: number;
  repository?: OrchestrationRepository;
  executors?: OrchestrationStageExecutors;
}): Promise<RunDueOrchestrationResult> {
  const now = params.now ?? new Date().toISOString();
  const warnings: string[] = [];

  let repository: OrchestrationRepository;
  try {
    repository = params.repository ?? (await getOrchestrationRepository());
  } catch (error) {
    console.error("[background-orchestration/service] repository unavailable", error);
    return { evaluatedAt: now, dueJobs: 0, results: [], warnings: ["repository-unavailable"] };
  }

  let executors = params.executors ?? null;
  if (!executors) {
    try {
      const affinityProvider = await getAffinityProvider();
      const userPipeline = await getBackgroundUserPipeline(now);
      const runShadowMarketStateGeneration = await getMarketStateShadowHookForProduction();
      const runShadowAssetStateGeneration = await getAssetStateShadowHookForProduction();
      executors = createProductionExecutors({
        repository,
        affinityProvider,
        userPipeline,
        now,
        checkProtectionFreshness: (job) => checkProtectionFreshnessForProduction(job, now),
        checkNewsRelevance: ({ job, previousSnapshotCapturedAt }) =>
          checkNewsRelevanceForSymbols({ symbols: job.symbols, previousSnapshotCapturedAt }),
        runShadowMarketStateGeneration,
        runShadowAssetStateGeneration,
      });
    } catch (error) {
      console.error("[background-orchestration/service] executor wiring failed", error);
      return { evaluatedAt: now, dueJobs: 0, results: [], warnings: ["executors-unavailable"] };
    }
  }

  let pending: OrchestrationJob[] = [];
  try {
    pending = await repository.listJobs({ status: "PENDING" });
  } catch (error) {
    console.error("[background-orchestration/service] listing jobs failed", error);
    return { evaluatedAt: now, dueJobs: 0, results: [], warnings: ["job-listing-unavailable"] };
  }

  const due = selectDueJobs(pending, now, params.limit ?? DEFAULT_DUE_JOB_LIMIT);
  const results: ExecuteJobResult[] = [];
  for (const job of due) {
    results.push(
      await executeOrchestrationJob({
        jobId: job.jobId,
        repository,
        executors,
        workerId: params.workerId,
        now,
      }),
    );
  }
  return { evaluatedAt: now, dueJobs: due.length, results, warnings };
}
