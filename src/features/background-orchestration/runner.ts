import { detectCheapWatchChange, isHeavyWorkWarranted } from "@/features/background-orchestration/cheap-watch";
import { snapshotScopeKey } from "@/features/background-orchestration/idempotency";
import { decideRetry, nextRetryAt } from "@/features/background-orchestration/retry-policy";
import {
  planStages,
  STAGE_ORDER_BY_JOB_TYPE,
} from "@/features/background-orchestration/stage-plan";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type {
  ActiveStateSummary,
  CheapWatchEntry,
  CheapWatchOutcome,
  OrchestrationFailure,
  OrchestrationJob,
  OrchestrationRun,
  OrchestrationStage,
  OrchestrationStageResult,
} from "@/features/background-orchestration/types";

/**
 * The runner — claims one job, executes its finite stage plan through
 * INJECTED executors, and records an immutable run. The runner itself
 * performs zero I/O beyond the repository: every engine/provider touch
 * lives behind the executor interface, which is what keeps this domain
 * vendor-free, transport-agnostic, and fully testable.
 *
 * Concurrency: the atomic repository claim is the ONLY execution gate — a
 * second worker (double cron tick, retry, race) simply fails to claim and
 * walks away without a run record. An abandoned lease (worker died) is
 * reclaimable after expiry; the zombie's late bookkeeping is rejected by
 * append-only run history and cannot double-complete the job.
 *
 * Failure: executors return typed failures (or throw → UNKNOWN); the
 * retry policy then either requeues the job (PENDING with a backoff dueAt,
 * bounded attempts) or terminally FAILs it. A failure NEVER fabricates an
 * engine result, an "all clear", or a skipped-as-succeeded state.
 */

export const DEFAULT_LEASE_SECONDS = 120;

export type AcquireContextResult =
  | {
      ok: true;
      entries: CheapWatchEntry[];
      activeState: ActiveStateSummary | null;
      providerStageCalled: boolean;
      reusedUpstreamResult: boolean;
    }
  | { ok: false; failure: OrchestrationFailure };

export type FanoutExecutorResult =
  { ok: true; counts: Record<string, number> } | { ok: false; failure: OrchestrationFailure };

/**
 * Full Portfolio Protection V1 — always `ok: true` (this is a read-only
 * freshness check, never a source of pipeline failure): a check that
 * itself fails to run degrades to `stale: false` at the call site, never
 * blocking or retrying the job over an observability-only signal.
 */
export type ProtectionFreshnessExecutorResult = { stale: boolean; reasons: string[] };

/**
 * Ultimate Pass Part 5 §10-14 — Closed-Market Non-Price Reevaluation.
 * Always `ok`-shaped implicitly true (no failure state at all, same
 * discipline as `ProtectionFreshnessExecutorResult`): a check that fails to
 * run degrades to `relevant: false`, never a source of pipeline failure.
 */
export type NewsRelevanceExecutorResult = { relevant: boolean; reasons: string[] };

export type GlobalMarketScanExecutorResult =
  { ok: true; counts: Record<string, number> } | { ok: false; failure: OrchestrationFailure };

export type OutcomeEvaluationExecutorResult =
  { ok: true; counts: Record<string, number> } | { ok: false; failure: OrchestrationFailure };

export type HeavyStage =
  "INTELLIGENCE_FUSION" | "SIGNAL_EVALUATION" | "RADAR_EVALUATION" | "PERSIST_RESULTS";

export type UserPipelineResult =
  | {
      ok: true;
      stageCounts: Partial<Record<HeavyStage, Record<string, number>>>;
      reusedUpstreamResult: boolean;
    }
  | {
      ok: false;
      failure: OrchestrationFailure;
      /**
       * Background User Pipeline Wiring — which heavy stage actually
       * failed, so the run record reflects real execution (a Radar
       * persistence failure must not read as an Intelligence/Fusion
       * failure). Absent → the historical default: the failure is
       * attributed to the first heavy stage.
       */
      failedStage?: HeavyStage;
      /** Counts for the heavy stages that genuinely COMPLETED before the failure — recorded as RAN in the run record. */
      completedStageCounts?: Partial<Record<HeavyStage, Record<string, number>>>;
    };

/**
 * The injected execution surface. Production wiring lives in `service.ts`;
 * tests inject engine-backed or failing executors. No executor is ever
 * imported by the domain — only called through this contract.
 */
export type OrchestrationStageExecutors = {
  acquireContext(job: OrchestrationJob): Promise<AcquireContextResult>;
  fanOutSharedChange(params: {
    job: OrchestrationJob;
    outcome: CheapWatchOutcome;
  }): Promise<FanoutExecutorResult>;
  runUserPipeline(params: {
    job: OrchestrationJob;
    outcome: CheapWatchOutcome | null;
  }): Promise<UserPipelineResult>;
  /**
   * Full Portfolio Protection V1 — optional; absent behaves exactly like
   * every pre-existing test/caller (`stale: false`, zero behavior change).
   * Called ONLY for `USER_EVALUATION` jobs whose price-based gate alone
   * would otherwise skip the heavy stages — never for a job that's already
   * heavy-warranted (no wasted read), and never for `SHARED_CHEAP_WATCH`
   * (protection coverage is a per-user, owned-holdings concern).
   */
  checkProtectionFreshness?(job: OrchestrationJob): Promise<ProtectionFreshnessExecutorResult>;
  /**
   * Ultimate Pass Part 5 §10-14 — Closed-Market Non-Price Reevaluation.
   * Optional; absent behaves exactly like every pre-existing test/caller
   * (`relevant: false`, zero behavior change). Called under the SAME
   * conditions as `checkProtectionFreshness` — only for `USER_EVALUATION`
   * jobs whose price-based gate alone would otherwise skip the heavy
   * stages, never for a job that's already heavy-warranted (no wasted
   * fetch), and never for `SHARED_CHEAP_WATCH`. `previousSnapshotCapturedAt`
   * is threaded through so the check can use the SAME "since last cycle"
   * cursor the price gate already maintains — no new persisted state.
   */
  checkNewsRelevance?(params: {
    job: OrchestrationJob;
    previousSnapshotCapturedAt: string | null;
  }): Promise<NewsRelevanceExecutorResult>;
  /**
   * `GLOBAL_MARKET_SCAN` — runs the Global Market Scanner
   * (features/market-scanner/service.ts). Deliberately NOT routed through
   * `acquireContext`/`CHEAP_WATCH`: the scanner discovers and prices its
   * own universe internally (it has no fixed per-job symbol list to
   * acquire quotes for), so `executeOrchestrationJob` dispatches this job
   * type through its own single-stage branch before Stage 1 even runs.
   */
  runGlobalMarketScan(job: OrchestrationJob): Promise<GlobalMarketScanExecutorResult>;
  /**
   * `OUTCOME_EVALUATION` — runs the daily Outcome Evaluation sweep
   * (features/outcome-evaluation/service.ts) across every user's Radar
   * situations. Same dispatch-bypass pattern as `runGlobalMarketScan`: no
   * per-job symbol list, so `executeOrchestrationJob` dispatches this job
   * type through its own single-stage branch before Stage 1 even runs.
   */
  runOutcomeEvaluation(job: OrchestrationJob): Promise<OutcomeEvaluationExecutorResult>;
};

export type ExecuteJobResult = {
  claimed: boolean;
  run: OrchestrationRun | null;
};

const HEAVY_USER_STAGES: HeavyStage[] = [
  "INTELLIGENCE_FUSION",
  "SIGNAL_EVALUATION",
  "RADAR_EVALUATION",
  "PERSIST_RESULTS",
];

function stageResult(
  stage: OrchestrationStage,
  status: OrchestrationStageResult["status"],
  reasonCode: string,
  extras: Partial<
    Pick<
      OrchestrationStageResult,
      "counts" | "providerStageCalled" | "reusedUpstreamResult" | "durationMs"
    >
  > = {},
): OrchestrationStageResult {
  return {
    stage,
    status,
    reasonCode,
    counts: extras.counts ?? {},
    providerStageCalled: extras.providerStageCalled ?? false,
    reusedUpstreamResult: extras.reusedUpstreamResult ?? false,
    durationMs: extras.durationMs ?? null,
  };
}

/** Canonical, deterministic stage ordering for the run record — independent of the order stages were produced in. */
function orderStageResults(
  job: OrchestrationJob,
  results: Map<OrchestrationStage, OrchestrationStageResult>,
): OrchestrationStageResult[] {
  return STAGE_ORDER_BY_JOB_TYPE[job.jobType]
    .filter((stage) => results.has(stage))
    .map((stage) => results.get(stage) as OrchestrationStageResult);
}

async function callExecutor<T>(
  invoke: () => Promise<T>,
): Promise<T | { ok: false; failure: OrchestrationFailure }> {
  try {
    return await invoke();
  } catch (error) {
    return {
      ok: false as const,
      failure: {
        classification: "UNKNOWN",
        reasonCode: `executor-threw:${error instanceof Error ? error.name : "unknown"}`,
      },
    };
  }
}

export async function executeOrchestrationJob(params: {
  jobId: string;
  repository: OrchestrationRepository;
  executors: OrchestrationStageExecutors;
  workerId: string;
  now: string;
  leaseSeconds?: number;
}): Promise<ExecuteJobResult> {
  const { repository, executors, workerId, now } = params;

  const job = await repository.claimJob(
    params.jobId,
    workerId,
    params.leaseSeconds ?? DEFAULT_LEASE_SECONDS,
    now,
  );
  // Not claimable (already running elsewhere, already terminal, unknown id)
  // — walk away. No run record is minted, so the actual owner's bookkeeping
  // is never disturbed.
  if (!job) return { claimed: false, run: null };

  const attempt = job.attemptCount + 1;
  const runId = `${job.jobId}:r:${attempt}`;
  const results = new Map<OrchestrationStage, OrchestrationStageResult>();
  const reasonCodes: string[] = [];

  const finish = async (
    status: OrchestrationRun["status"],
    failure: OrchestrationFailure | null,
  ): Promise<OrchestrationRun> => {
    let retryScheduledAt: string | null = null;
    if (failure) {
      const decision = decideRetry(failure, attempt);
      reasonCodes.push(decision.reasonCode);
      if (decision.retry && decision.delayMinutes !== null) {
        retryScheduledAt = nextRetryAt(now, decision.delayMinutes);
        await repository.completeJob(job.jobId, {
          status: "PENDING",
          attemptCount: attempt,
          dueAt: retryScheduledAt ?? undefined,
          now,
        });
      } else {
        await repository.completeJob(job.jobId, {
          status: "FAILED",
          attemptCount: attempt,
          now,
        });
      }
    } else {
      await repository.completeJob(job.jobId, {
        status: "SUCCEEDED",
        attemptCount: attempt,
        now,
      });
    }

    const run: OrchestrationRun = {
      runId,
      jobId: job.jobId,
      attempt,
      startedAt: now,
      completedAt: now,
      status,
      stageResults: orderStageResults(job, results),
      failure,
      retryScheduledAt,
      reasonCodes,
    };
    // Run history is an append-only audit; a duplicate (zombie worker's
    // late write) is rejected by the repository and must never undo the
    // job-state transition above.
    try {
      await repository.saveRun(run);
    } catch (error) {
      console.error("[background-orchestration/runner] saveRun failed — audit record lost", error);
    }
    return run;
  };

  // GLOBAL_MARKET_SCAN — a single-stage, shared-scope job that bypasses
  // ACQUIRE_CONTEXT/CHEAP_WATCH/planStages entirely: it has no per-job
  // symbol list to acquire quotes for (the scanner discovers its own
  // universe), and its "change detection" is the scanner's own candidate
  // filter, not the shared cheap-watch snapshot diff. Dispatched here,
  // before Stage 1, so the SHARED_CHEAP_WATCH/USER_EVALUATION flow below is
  // completely undisturbed by this job type's existence.
  if (job.jobType === "GLOBAL_MARKET_SCAN") {
    const scan = await callExecutor(() => executors.runGlobalMarketScan(job));
    if (!scan.ok) {
      results.set(
        "GLOBAL_MARKET_SCAN",
        stageResult("GLOBAL_MARKET_SCAN", "FAILED", scan.failure.reasonCode),
      );
      return { claimed: true, run: await finish("FAILED", scan.failure) };
    }
    results.set(
      "GLOBAL_MARKET_SCAN",
      stageResult("GLOBAL_MARKET_SCAN", "RAN", "scan:completed", {
        counts: scan.counts,
        providerStageCalled: true,
      }),
    );
    return { claimed: true, run: await finish("SUCCEEDED", null) };
  }

  // OUTCOME_EVALUATION — same single-stage, shared-scope dispatch-bypass
  // pattern as GLOBAL_MARKET_SCAN above: no per-job symbol list, no
  // relationship to the shared cheap-watch snapshot diff.
  if (job.jobType === "OUTCOME_EVALUATION") {
    const evaluation = await callExecutor(() => executors.runOutcomeEvaluation(job));
    if (!evaluation.ok) {
      results.set(
        "OUTCOME_EVALUATION",
        stageResult("OUTCOME_EVALUATION", "FAILED", evaluation.failure.reasonCode),
      );
      return { claimed: true, run: await finish("FAILED", evaluation.failure) };
    }
    results.set(
      "OUTCOME_EVALUATION",
      stageResult("OUTCOME_EVALUATION", "RAN", "outcome-evaluation:completed", {
        counts: evaluation.counts,
        providerStageCalled: true,
      }),
    );
    return { claimed: true, run: await finish("SUCCEEDED", null) };
  }

  // Stage 1 — ACQUIRE_CONTEXT (injected; the only stage that may reach a
  // provider, via the existing shared market-data caches).
  const acquired = await callExecutor(() => executors.acquireContext(job));
  if (!acquired.ok) {
    results.set(
      "ACQUIRE_CONTEXT",
      stageResult("ACQUIRE_CONTEXT", "FAILED", acquired.failure.reasonCode),
    );
    return { claimed: true, run: await finish("FAILED", acquired.failure) };
  }
  results.set(
    "ACQUIRE_CONTEXT",
    stageResult("ACQUIRE_CONTEXT", "RAN", "acquired", {
      counts: { entriesAcquired: acquired.entries.length },
      providerStageCalled: acquired.providerStageCalled,
      reusedUpstreamResult: acquired.reusedUpstreamResult,
    }),
  );

  // Stage 2 — CHEAP_WATCH (pure; skipped for fanout-spawned user jobs whose
  // meaningful change was already established by the shared watch).
  const sharedChangeSettled = job.jobType === "USER_EVALUATION" && job.sharedChangeKey !== null;
  let outcome: CheapWatchOutcome | null = null;
  // Ultimate Pass Part 5 §10-14 — the PREVIOUS snapshot's `capturedAt`,
  // hoisted out of the `else` block below so the news-relevance check
  // (which needs "since last cycle", not "since this cycle's own new
  // snapshot") can read it too. `null` on the shared-change-settled branch
  // (no per-user snapshot was read this tick) and on a genuine baseline.
  let previousSnapshotCapturedAt: string | null = null;
  if (sharedChangeSettled) {
    results.set(
      "CHEAP_WATCH",
      stageResult("CHEAP_WATCH", "SKIPPED", "skip:shared-change-pre-established", {
        reusedUpstreamResult: true,
      }),
    );
  } else {
    const scopeKey = snapshotScopeKey(job.scopeKind, job.userId, job.symbols);
    const previous = await repository.getSnapshot(scopeKey);
    previousSnapshotCapturedAt = previous?.capturedAt ?? null;
    outcome = detectCheapWatchChange({
      scopeKey,
      previous,
      entries: acquired.entries,
      evaluatedAt: now,
    });
    await repository.saveSnapshot(outcome.snapshot);
    reasonCodes.push(...outcome.reasons);
    results.set(
      "CHEAP_WATCH",
      stageResult("CHEAP_WATCH", "RAN", `cheap-watch:overall=${outcome.overallClass}`, {
        counts: { symbolsEvaluated: outcome.symbolChanges.length },
      }),
    );
  }

  // Full Portfolio Protection V1 — a SECOND, independent reason to warrant
  // the heavy stack, additive to the price gate: an owned holding whose
  // last protective decision has gone stale (see `protection-freshness.ts`)
  // regardless of price movement. Only checked when it could actually
  // change the outcome (not already heavy-warranted by price/bootstrap/
  // shared-change, and only for real per-user jobs) — a bounded, cheap,
  // read-only check, never a second engine run. A missing executor or a
  // thrown check degrades to `false` — an observability-only signal must
  // never fail or retry the job.
  const bootstrap = job.jobType === "USER_EVALUATION" && job.triggerReason === "BOOTSTRAP";
  let protectionStale = false;
  if (
    job.jobType === "USER_EVALUATION" &&
    !sharedChangeSettled &&
    !bootstrap &&
    !isHeavyWorkWarranted(outcome?.overallClass ?? "NO_CHANGE") &&
    executors.checkProtectionFreshness
  ) {
    try {
      const freshness = await executors.checkProtectionFreshness(job);
      protectionStale = freshness.stale;
      reasonCodes.push(...freshness.reasons);
    } catch (error) {
      console.error(
        "[background-orchestration/runner] checkProtectionFreshness threw — treating as fresh, never blocking the job",
        error,
      );
    }
  }

  // Ultimate Pass Part 5 §10-14 — Closed-Market Non-Price Reevaluation, the
  // THIRD independent reason to warrant the heavy stack. Same "only when it
  // could actually change the outcome" gate as protection freshness above,
  // additionally skipped when protection already warranted heavy work (no
  // point fetching news for a symbol whose heavy stack is running anyway).
  let newsRelevant = false;
  if (
    job.jobType === "USER_EVALUATION" &&
    !sharedChangeSettled &&
    !bootstrap &&
    !protectionStale &&
    !isHeavyWorkWarranted(outcome?.overallClass ?? "NO_CHANGE") &&
    executors.checkNewsRelevance
  ) {
    try {
      const relevance = await executors.checkNewsRelevance({ job, previousSnapshotCapturedAt });
      newsRelevant = relevance.relevant;
      reasonCodes.push(...relevance.reasons);
    } catch (error) {
      console.error(
        "[background-orchestration/runner] checkNewsRelevance threw — treating as not relevant, never blocking the job",
        error,
      );
    }
  }

  const plan = planStages({
    jobType: job.jobType,
    changeClass: outcome?.overallClass ?? "NO_CHANGE",
    sharedChangeSettled,
    bootstrap,
    protectionStale,
    newsRelevant,
  });
  const plannedByStage = new Map(plan.map((entry) => [entry.stage, entry]));

  // Stage 3 (shared) — USER_FANOUT.
  if (job.jobType === "SHARED_CHEAP_WATCH") {
    const planned = plannedByStage.get("USER_FANOUT");
    if (!planned?.planned || !outcome) {
      results.set(
        "USER_FANOUT",
        stageResult("USER_FANOUT", "SKIPPED", planned?.reasonCode ?? "skip:not-planned"),
      );
      return { claimed: true, run: await finish("SUCCEEDED", null) };
    }
    const fanout = await callExecutor(() => executors.fanOutSharedChange({ job, outcome }));
    if (!fanout.ok) {
      results.set("USER_FANOUT", stageResult("USER_FANOUT", "FAILED", fanout.failure.reasonCode));
      return { claimed: true, run: await finish("FAILED", fanout.failure) };
    }
    results.set(
      "USER_FANOUT",
      stageResult("USER_FANOUT", "RAN", "fanout:completed", { counts: fanout.counts }),
    );
    return { claimed: true, run: await finish("SUCCEEDED", null) };
  }

  // Stages 3-6 (user) — the finite heavy sequence: Intelligence/Fusion →
  // Signal → Radar → persist. One pass, no recursion — Radar never
  // re-invokes Signal within a run.
  const heavyPlanned = plannedByStage.get("INTELLIGENCE_FUSION")?.planned ?? false;
  if (!heavyPlanned) {
    for (const stage of HEAVY_USER_STAGES) {
      results.set(
        stage,
        stageResult(stage, "SKIPPED", plannedByStage.get(stage)?.reasonCode ?? "skip:not-planned"),
      );
    }
    return { claimed: true, run: await finish("SUCCEEDED", null) };
  }

  const pipeline = await callExecutor(() => executors.runUserPipeline({ job, outcome }));
  if (!pipeline.ok) {
    // Attribute the failure to the stage that genuinely failed (default:
    // the first heavy stage), record completed prior stages as RAN, and
    // everything after the failure as SKIPPED — the run record reflects
    // real execution, never a collapsed "everything failed at once".
    const failedStage: HeavyStage =
      "failedStage" in pipeline && pipeline.failedStage
        ? pipeline.failedStage
        : "INTELLIGENCE_FUSION";
    const completedCounts =
      "completedStageCounts" in pipeline ? (pipeline.completedStageCounts ?? {}) : {};
    const failedIndex = HEAVY_USER_STAGES.indexOf(failedStage);
    HEAVY_USER_STAGES.forEach((stage, index) => {
      if (index < failedIndex) {
        results.set(
          stage,
          stageResult(stage, "RAN", "ran", { counts: completedCounts[stage] ?? {} }),
        );
      } else if (index === failedIndex) {
        results.set(stage, stageResult(stage, "FAILED", pipeline.failure.reasonCode));
      } else {
        results.set(stage, stageResult(stage, "SKIPPED", "skip:prior-stage-failed"));
      }
    });
    return { claimed: true, run: await finish("FAILED", pipeline.failure) };
  }
  for (const stage of HEAVY_USER_STAGES) {
    results.set(
      stage,
      stageResult(stage, "RAN", "ran", {
        counts: pipeline.stageCounts[stage] ?? {},
        reusedUpstreamResult: pipeline.reusedUpstreamResult,
      }),
    );
  }
  return { claimed: true, run: await finish("SUCCEEDED", null) };
}
