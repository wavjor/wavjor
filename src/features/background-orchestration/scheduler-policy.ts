import {
  buildIdempotencyKey,
  normalizeSymbols,
} from "@/features/background-orchestration/idempotency";
import type {
  OrchestrationJob,
  OrchestrationJobStatus,
} from "@/features/background-orchestration/types";

/**
 * Scheduler policy — pure "what is due, in what order?" decisions. The
 * runtime trigger (cron / serverless schedule / queue worker) is an
 * ADAPTER that calls these functions and the service layer; no vendor
 * scheduling product is imported anywhere in this domain.
 */

/** Bounded batch per scheduling tick — a worker never drains an unbounded queue in one invocation (serverless execution time is bounded). */
export const DEFAULT_DUE_JOB_LIMIT = 10;

/** Default scheduling priority for ordinary (non-change-driven) shared watch jobs. */
export const SCHEDULED_WATCH_BASE_PRIORITY = 50;

/** PENDING + due, ordered by priority DESC, then dueAt ASC, then jobId ASC — fully deterministic for equal priorities. */
export function selectDueJobs(
  jobs: OrchestrationJob[],
  now: string,
  limit: number = DEFAULT_DUE_JOB_LIMIT,
): OrchestrationJob[] {
  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs)) return [];
  return jobs
    .filter((job) => job.status === "PENDING" && Date.parse(job.dueAt) <= nowMs)
    .sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      const dueDelta = Date.parse(a.dueAt) - Date.parse(b.dueAt);
      if (dueDelta !== 0) return dueDelta;
      return a.jobId.localeCompare(b.jobId);
    })
    .slice(0, Math.max(0, limit));
}

/**
 * Builds a shared cheap-watch job with deterministic identity. `null` when
 * the input cannot honestly mint one (empty symbols, unparseable clock) —
 * fail closed, never a garbage job.
 */
export function buildSharedCheapWatchJob(params: {
  symbols: string[];
  evaluatedAt: string;
  priority?: number;
  reasonCodes?: string[];
  status?: OrchestrationJobStatus;
}): OrchestrationJob | null {
  const symbols = normalizeSymbols(params.symbols);
  if (symbols.length === 0) return null;
  const jobId = buildIdempotencyKey({
    jobType: "SHARED_CHEAP_WATCH",
    scopeKind: "shared",
    userId: null,
    symbols,
    evaluatedAt: params.evaluatedAt,
  });
  if (!jobId) return null;
  return {
    jobId,
    idempotencyKey: jobId,
    jobType: "SHARED_CHEAP_WATCH",
    scopeKind: "shared",
    userId: null,
    symbols,
    priority: params.priority ?? SCHEDULED_WATCH_BASE_PRIORITY,
    reasonCodes: params.reasonCodes ?? ["schedule:shared-cheap-watch"],
    sharedChangeKey: null,
    dueAt: params.evaluatedAt,
    status: params.status ?? "PENDING",
    attemptCount: 0,
    leaseOwner: null,
    leaseExpiresAt: null,
    createdAt: params.evaluatedAt,
    updatedAt: params.evaluatedAt,
  };
}
