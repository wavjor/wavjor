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
  getOrchestrationRepository,
} from "@/features/background-orchestration/persistence";
import { computePriority } from "@/features/background-orchestration/priority";
import {
  executeOrchestrationJob,
  type OrchestrationStageExecutors,
  type UserPipelineResult,
  type ExecuteJobResult,
} from "@/features/background-orchestration/runner";
import {
  buildSharedCheapWatchJob,
  selectDueJobs,
  DEFAULT_DUE_JOB_LIMIT,
} from "@/features/background-orchestration/scheduler-policy";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type { CheapWatchEntry, OrchestrationJob } from "@/features/background-orchestration/types";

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
 * User pipeline wiring: the heavy per-user pipeline (Intelligence/Fusion →
 * Signal → Radar with a real user's holdings) requires SESSIONLESS,
 * service-role access to a user's portfolio — a privileged data path that
 * deserves its own review and is deliberately NOT wired in this phase
 * (`user-pipeline-not-wired`). Until a `userPipeline` executor is
 * supplied, fanout enqueues user jobs as DEFERRED — an honest "awaiting
 * wiring" state, never a job doomed to fail. This is the smallest next
 * decision that unblocks full background evaluation.
 *
 * Dashboard path (documented for the next phases): once user pipelines run
 * in the background, `signal_states`, `radar_situations`, and the
 * intelligence outputs they persist become the PREPARED state a Dashboard
 * request reads directly — replacing today's synchronous
 * `buildWavjorIntelligenceContext()` call chain on page load.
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

export function createProductionExecutors(options: {
  repository: OrchestrationRepository;
  affinityProvider: AffinityProvider;
  /** The sessionless per-user heavy pipeline — NOT wired in V1 (see module doc comment). When absent, fanned-out user jobs are enqueued DEFERRED. */
  userPipeline?: (params: { job: OrchestrationJob }) => Promise<UserPipelineResult>;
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

    async runUserPipeline({ job }) {
      if (!userPipeline) {
        return {
          ok: false,
          failure: { classification: "NON_RETRYABLE", reasonCode: "not-wired:user-pipeline" },
        };
      }
      return userPipeline({ job });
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
      executors = createProductionExecutors({ repository, affinityProvider, now });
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
