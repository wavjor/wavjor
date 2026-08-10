import "server-only";
import { getQuotes } from "@/lib/market-data";
import {
  buildSharedChange,
  buildUserEvaluationJobs,
  findAffectedUsers,
  changedSymbolsWarrantingFanout,
} from "@/features/background-orchestration/fanout";
import type { AffinityProvider } from "@/features/background-orchestration/fanout";
import {
  getAffinityProvider,
  getBackgroundUserPipeline,
  getOrchestrationRepository,
  resolveBootstrapSymbolsForUser,
  resolveSharedWatchUniverseForProduction,
} from "@/features/background-orchestration/persistence";
import type { BootstrapSymbolResolution } from "@/features/background-orchestration/user-context";
import { isValidUserId } from "@/features/personal-intelligence/sessionless";
import { computePriority } from "@/features/background-orchestration/priority";
import {
  executeOrchestrationJob,
  type OrchestrationStageExecutors,
  type UserPipelineResult,
  type ExecuteJobResult,
} from "@/features/background-orchestration/runner";
import {
  buildSharedCheapWatchJob,
  buildUserBootstrapJob,
  selectDueJobs,
  DEFAULT_DUE_JOB_LIMIT,
} from "@/features/background-orchestration/scheduler-policy";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type {
  CheapWatchEntry,
  CheapWatchOutcome,
  OrchestrationJob,
} from "@/features/background-orchestration/types";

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
  now: string;
}): OrchestrationStageExecutors {
  const { repository, affinityProvider, userPipeline, now } = options;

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
      executors = createProductionExecutors({ repository, affinityProvider, userPipeline, now });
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
