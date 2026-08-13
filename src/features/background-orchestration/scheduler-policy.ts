import {
  buildIdempotencyKey,
  normalizeSymbols,
} from "@/features/background-orchestration/idempotency";
import type {
  OrchestrationJob,
  OrchestrationJobStatus,
} from "@/features/background-orchestration/types";

/** Below URGENT (90) and MEANINGFUL (60) change-driven work, above routine scans — a new/changed user context should be prepared promptly without outranking live market urgency. */
export const USER_BOOTSTRAP_PRIORITY = 50;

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

/** Below routine shared-watch priority — the scanner is exploratory (discovers new candidates), never reactive to an already-known change, so it never outranks change-driven or bootstrap work. */
export const GLOBAL_MARKET_SCAN_BASE_PRIORITY = 40;

/** Lowest of all — a daily measurement sweep with no time pressure; it should never contend with same-tick market-reactive or user-context work for the bounded per-tick job slot. */
export const OUTCOME_EVALUATION_BASE_PRIORITY = 10;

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
 * Builds a BOOTSTRAP `USER_EVALUATION` job (Background User Pipeline
 * Wiring) — the user's own context changed, so the evaluation is warranted
 * without any market movement. Identity is the standard user-evaluation
 * idempotency key (no change fingerprint): repeated bootstrap triggers for
 * the same user inside one evaluation bucket collapse onto one job, so a
 * burst of onboarding mutations cannot spam duplicate lifecycle history.
 * EMPTY `symbols` is valid — a brand-new user with nothing tracked still
 * gets an initial prepared Signal/Radar state. `null` only when the clock
 * cannot honestly mint an identity (fail closed).
 */
export function buildUserBootstrapJob(params: {
  userId: string;
  symbols: string[];
  evaluatedAt: string;
  priority?: number;
  reasonCodes?: string[];
}): OrchestrationJob | null {
  const symbols = normalizeSymbols(params.symbols);
  const jobId = buildIdempotencyKey({
    jobType: "USER_EVALUATION",
    scopeKind: "user",
    userId: params.userId,
    symbols,
    evaluatedAt: params.evaluatedAt,
  });
  if (!jobId) return null;
  return {
    jobId,
    idempotencyKey: jobId,
    jobType: "USER_EVALUATION",
    scopeKind: "user",
    userId: params.userId,
    symbols,
    priority: params.priority ?? USER_BOOTSTRAP_PRIORITY,
    reasonCodes: params.reasonCodes ?? ["schedule:user-bootstrap"],
    // No shared change exists and none is fabricated — bootstrap's cheap
    // watch runs honestly and simply no longer gates the heavy stages.
    sharedChangeKey: null,
    triggerReason: "BOOTSTRAP",
    dueAt: params.evaluatedAt,
    status: "PENDING",
    attemptCount: 0,
    leaseOwner: null,
    leaseExpiresAt: null,
    createdAt: params.evaluatedAt,
    updatedAt: params.evaluatedAt,
  };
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

/**
 * Builds a `GLOBAL_MARKET_SCAN` job — always shared-scope, no userId. Unlike
 * `buildSharedCheapWatchJob`, an EMPTY `symbols` list is valid and expected:
 * the scanner discovers its own universe at run time
 * (features/market-scanner/universe.ts) rather than being handed a fixed
 * symbol set, so rejecting empty symbols here would make the job
 * unschedulable. `null` only when the clock cannot honestly mint an
 * identity (fail closed) — the same as every other builder in this module.
 */
export function buildGlobalMarketScanJob(params: {
  evaluatedAt: string;
  priority?: number;
  reasonCodes?: string[];
  status?: OrchestrationJobStatus;
}): OrchestrationJob | null {
  const jobId = buildIdempotencyKey({
    jobType: "GLOBAL_MARKET_SCAN",
    scopeKind: "shared",
    userId: null,
    symbols: [],
    evaluatedAt: params.evaluatedAt,
  });
  if (!jobId) return null;
  return {
    jobId,
    idempotencyKey: jobId,
    jobType: "GLOBAL_MARKET_SCAN",
    scopeKind: "shared",
    userId: null,
    symbols: [],
    priority: params.priority ?? GLOBAL_MARKET_SCAN_BASE_PRIORITY,
    reasonCodes: params.reasonCodes ?? ["schedule:global-market-scan"],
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

/**
 * Builds an `OUTCOME_EVALUATION` job — always shared-scope, no userId, no
 * fixed symbol list (it reads across every user's Radar situations in one
 * bounded pass). Same "empty symbols is valid" discipline as
 * `buildGlobalMarketScanJob`; `null` only when the clock cannot honestly
 * mint an identity.
 */
export function buildOutcomeEvaluationJob(params: {
  evaluatedAt: string;
  priority?: number;
  reasonCodes?: string[];
  status?: OrchestrationJobStatus;
}): OrchestrationJob | null {
  const jobId = buildIdempotencyKey({
    jobType: "OUTCOME_EVALUATION",
    scopeKind: "shared",
    userId: null,
    symbols: [],
    evaluatedAt: params.evaluatedAt,
  });
  if (!jobId) return null;
  return {
    jobId,
    idempotencyKey: jobId,
    jobType: "OUTCOME_EVALUATION",
    scopeKind: "shared",
    userId: null,
    symbols: [],
    priority: params.priority ?? OUTCOME_EVALUATION_BASE_PRIORITY,
    reasonCodes: params.reasonCodes ?? ["schedule:outcome-evaluation"],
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
