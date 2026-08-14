import "server-only";
import { timingSafeEqual, createHash } from "node:crypto";
import { serverEnv } from "@/lib/env.server";
import {
  runDueOrchestration,
  scheduleSharedCheapWatchFromTrackedUniverse,
  scheduleGlobalMarketScan,
  scheduleOutcomeEvaluation,
  schedulePeriodicUserEvaluation,
  type ScheduleSharedCheapWatchFromUniverseResult,
  type ScheduleSharedCheapWatchResult,
  type SchedulePeriodicUserEvaluationResult,
} from "@/features/background-orchestration/service";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type { OrchestrationStageExecutors } from "@/features/background-orchestration/runner";

/**
 * Runtime Trigger + Bootstrap Hooks phase — the transport-agnostic core
 * behind `POST /api/internal/orchestration/run`. Contains the ENTIRE
 * authorization + invocation logic so the route handler stays a pure
 * Request → Response adapter with zero business logic of its own (and so
 * this logic is directly unit-testable without spinning up Next's route
 * harness).
 *
 * Zero intelligence/business logic lives here either — this only decides
 * "is the caller allowed to ask for due work to run" and "how much due
 * work is one invocation allowed to claim," then delegates entirely to
 * `runDueOrchestration()` (frozen). Duplicate/concurrent invocations are
 * safe purely because `runDueOrchestration` → `executeOrchestrationJob`
 * already goes through the repository's atomic claim/lease — this module
 * adds no locking of its own and needs none.
 *
 * Shared Cheap Watch activation: every invocation ALSO asks
 * `scheduleSharedCheapWatchFromTrackedUniverse()` to ensure a shared
 * cheap-watch job is queued if one is due — that call's own idempotency
 * key already buckets to once per 15 minutes, so calling it on every
 * 5-minute tick is free/harmless, not a new cadence to manage here. A
 * scheduling failure is swallowed (logged, never thrown) so it can never
 * block processing of whatever is ALREADY due — the response contract
 * (`{processed, succeeded, failed, deferred}`) is unchanged by this.
 */

/**
 * Bounded batch per HTTP-triggered tick. Operational tuning, not a locked
 * product rule — raise/lower freely as real serverless timeout/throughput
 * data comes in; nothing else in the architecture depends on this exact
 * number. Centralized here (not duplicated between the route and any
 * future adapter) as the one knob for "how much due work per invocation."
 */
export const MAX_JOBS_PER_ORCHESTRATION_TRIGGER = 10;

const REQUIRED_HEADER = "x-orchestration-secret";

/** Fixed-length digest comparison — sidesteps `timingSafeEqual`'s equal-length requirement and avoids leaking the configured secret's length via a mismatched-length exception, regardless of what the caller sends. */
function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * Fails closed on every branch: no configured secret → never authorized in
 * ANY environment (never "open" just because deployment forgot to set it);
 * no/empty provided header → never authorized; mismatched secret → never
 * authorized. Comparison is constant-time so response timing can't be used
 * to guess the secret byte-by-byte.
 */
export function isAuthorizedOrchestrationTrigger(providedSecret: string | null): boolean {
  const configured = serverEnv.ORCHESTRATION_INTERNAL_SECRET;
  if (!configured || !providedSecret) return false;
  return timingSafeEqual(digest(configured), digest(providedSecret));
}

export function extractOrchestrationSecret(request: Request): string | null {
  return request.headers.get(REQUIRED_HEADER);
}

/** Compact, non-sensitive operational summary — counts only, never job/run payloads, userIds, or financial data. */
export type OrchestrationTriggerSummary = {
  processed: number;
  succeeded: number;
  failed: number;
  /** Selected as due but not actually claimed this tick (lost the atomic claim race to a concurrent invocation) — never double-executed, never silently dropped; it remains PENDING and is picked up by a later tick. */
  deferred: number;
};

/**
 * The one thing the runtime trigger does: ask the (frozen) orchestration
 * service to process a bounded batch of currently-due work, then compress
 * its result into an operational summary. No userId or job payload is ever
 * accepted from the caller — this always means "process whatever is
 * globally due," never "run this specific thing." `repository`/`executors`
 * are injectable ONLY for tests (same convention as `runDueOrchestration`
 * itself) — the real route never supplies them, so production always uses
 * the real service-role-backed wiring.
 */
export async function runOrchestrationTrigger(
  params: {
    workerId?: string;
    /** Test-only explicit clock (same convention as `runDueOrchestration`'s own `now`) — production always omits this, defaulting to the real wall clock. */
    now?: string;
    repository?: OrchestrationRepository;
    executors?: OrchestrationStageExecutors;
    /** Injectable for tests; defaults to the real, service-role-backed universe scheduling call. */
    scheduleSharedWatch?: (params: {
      evaluatedAt?: string;
      repository?: OrchestrationRepository;
    }) => Promise<ScheduleSharedCheapWatchFromUniverseResult>;
    /** Injectable for tests; defaults to the real global-scan scheduling call. */
    scheduleGlobalScan?: (params: {
      evaluatedAt?: string;
      repository?: OrchestrationRepository;
    }) => Promise<ScheduleSharedCheapWatchResult>;
    /** Injectable for tests; defaults to the real outcome-evaluation scheduling call. */
    scheduleOutcomeEval?: (params: {
      evaluatedAt?: string;
      repository?: OrchestrationRepository;
    }) => Promise<ScheduleSharedCheapWatchResult>;
    /** Injectable for tests; defaults to the real periodic user-evaluation heartbeat scheduling call (Always-On Fix V1). */
    schedulePeriodicUserEval?: (params: {
      evaluatedAt?: string;
      repository?: OrchestrationRepository;
    }) => Promise<SchedulePeriodicUserEvaluationResult>;
  } = {},
): Promise<OrchestrationTriggerSummary> {
  const now = params.now ?? new Date().toISOString();

  // Ensure the shared-truth watch is queued (or already-bucketed) BEFORE
  // processing due work, so a genuinely new shared change this tick can
  // itself become due-and-claimable in the SAME call below — never
  // blocking on failure (an outage here must never stop already-due
  // BOOTSTRAP/CHANGE_DRIVEN jobs from running).
  try {
    const scheduleSharedWatch =
      params.scheduleSharedWatch ?? scheduleSharedCheapWatchFromTrackedUniverse;
    await scheduleSharedWatch({ evaluatedAt: now, repository: params.repository });
  } catch (error) {
    console.error("[background-orchestration/trigger] shared watch scheduling failed", error);
  }

  // Ensure a Global Market Scan is queued (or already-bucketed) — a
  // parallel, structurally independent activation from the shared watch
  // above (own 20-minute idempotency bucket, own job type, own executor).
  // A scheduling failure here is likewise swallowed: it must never block
  // already-due SHARED_CHEAP_WATCH/USER_EVALUATION work from running this
  // tick. Rollout gating (feature flag) is applied inside
  // `scheduleGlobalMarketScan`'s caller chain once wired — see
  // FINAL_V2_PRODUCTION_WIRING_REPORT.md.
  try {
    const scheduleGlobalScan = params.scheduleGlobalScan ?? scheduleGlobalMarketScan;
    await scheduleGlobalScan({ evaluatedAt: now, repository: params.repository });
  } catch (error) {
    console.error("[background-orchestration/trigger] global market scan scheduling failed", error);
  }

  // Ensure the daily Outcome Evaluation sweep is queued (or already-
  // bucketed) — its own 24-hour idempotency bucket means this only ever
  // actually enqueues once per day, regardless of tick frequency. No
  // feature-flag gate (see `scheduleOutcomeEvaluation`'s own doc comment):
  // read-only measurement, always on once wired.
  try {
    const scheduleOutcomeEval = params.scheduleOutcomeEval ?? scheduleOutcomeEvaluation;
    await scheduleOutcomeEval({ evaluatedAt: now, repository: params.repository });
  } catch (error) {
    console.error("[background-orchestration/trigger] outcome evaluation scheduling failed", error);
  }

  // Always-On Fix V1 — ensure the periodic user-evaluation heartbeat is
  // queued for every eligible user not-recently-evaluated. Own 10-minute
  // idempotency bucket per user (`PERIODIC_USER_EVALUATION_BUCKET_MINUTES`),
  // structurally independent from the other three paths — a scheduling
  // failure here likewise never blocks already-due work from running this
  // tick.
  try {
    const schedulePeriodicUserEval =
      params.schedulePeriodicUserEval ?? schedulePeriodicUserEvaluation;
    await schedulePeriodicUserEval({ evaluatedAt: now, repository: params.repository });
  } catch (error) {
    console.error("[background-orchestration/trigger] periodic user evaluation scheduling failed", error);
  }

  const result = await runDueOrchestration({
    workerId: params.workerId ?? "internal-http-trigger",
    now,
    limit: MAX_JOBS_PER_ORCHESTRATION_TRIGGER,
    repository: params.repository,
    executors: params.executors,
  });

  let succeeded = 0;
  let failed = 0;
  let deferred = 0;
  for (const entry of result.results) {
    if (!entry.claimed) {
      deferred += 1;
      continue;
    }
    // `executeOrchestrationJob` only ever produces SUCCEEDED/FAILED for a
    // claimed run (see runner.ts) — no third status branch exists.
    if (entry.run?.status === "SUCCEEDED") succeeded += 1;
    else failed += 1;
  }

  return { processed: result.dueJobs, succeeded, failed, deferred };
}
