import { describe, expect, it } from "vitest";
import {
  executeOrchestrationJob,
  type OrchestrationStageExecutors,
} from "@/features/background-orchestration/runner";
import { createInMemoryOrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import {
  buildIdempotencyKey,
  snapshotScopeKey,
} from "@/features/background-orchestration/idempotency";
import {
  buildGlobalMarketScanJob,
  buildOutcomeEvaluationJob,
  buildPeriodicUserEvaluationJob,
} from "@/features/background-orchestration/scheduler-policy";
import {
  buildEntry,
  buildSharedJob,
  ORCH_FIXTURE_NOW,
} from "@/features/background-orchestration/test-fixtures";
import type { OrchestrationJob } from "@/features/background-orchestration/types";
import { evaluateSignalEngine } from "@/features/signal-engine/lifecycle";
import { evaluateRadarEngine } from "@/features/radar-engine/lifecycle";
import { buildRadarFusedSituation } from "@/features/radar-engine/test-fixtures";
import type { SignalRecord } from "@/features/signal-engine/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

const EMPTY_META = {
  hasVerifiedLiveEventEvidence: false,
  hasSimulatedEventEvidence: false,
  hasMacroEvidence: false,
};

function executors(
  overrides: Partial<OrchestrationStageExecutors> = {},
): OrchestrationStageExecutors {
  return {
    acquireContext: async () => ({
      ok: true,
      entries: [buildEntry()],
      activeState: null,
      providerStageCalled: false,
      reusedUpstreamResult: true,
    }),
    fanOutSharedChange: async () => ({ ok: true, counts: { usersAffected: 0, jobsEnqueued: 0 } }),
    runUserPipeline: async () => ({ ok: true, stageCounts: {}, reusedUpstreamResult: false }),
    runGlobalMarketScan: async () => ({ ok: true, counts: {} }),
    runOutcomeEvaluation: async () => ({ ok: true, counts: {} }),
    ...overrides,
  };
}

function buildUserJob(now: string, sharedChangeKey: string | null = "chg:test"): OrchestrationJob {
  const jobId = buildIdempotencyKey({
    jobType: "USER_EVALUATION",
    scopeKind: "user",
    userId: "user-1",
    symbols: ["AAPL"],
    evaluatedAt: now,
    changeFingerprint: "fp1",
  });
  if (!jobId) throw new Error("test: bad clock");
  return {
    jobId,
    idempotencyKey: jobId,
    jobType: "USER_EVALUATION",
    scopeKind: "user",
    userId: "user-1",
    symbols: ["AAPL"],
    priority: 60,
    reasonCodes: [],
    sharedChangeKey,
    dueAt: now,
    status: "PENDING",
    attemptCount: 0,
    leaseOwner: null,
    leaseExpiresAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

describe("orchestration runner", () => {
  it("baseline shared run succeeds, records skip reasons, and orders stages canonically", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedJob();
    await repository.enqueueJob(job);

    const { claimed, run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    expect(claimed).toBe(true);
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.stageResults.map((entry) => entry.stage)).toEqual([
      "ACQUIRE_CONTEXT",
      "CHEAP_WATCH",
      "USER_FANOUT",
    ]);
    const fanout = run?.stageResults.find((entry) => entry.stage === "USER_FANOUT");
    expect(fanout?.status).toBe("SKIPPED");
    expect(fanout?.reasonCode).toBe("skip:change-class-BASELINE");
    expect((await repository.getJob(job.jobId))?.status).toBe("SUCCEEDED");
  });

  it("a succeeded job cannot be executed again; a running job cannot be double-claimed", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    const again = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(),
      workerId: "w2",
      now: "2026-08-10T12:01:00.000Z",
    });
    expect(again.claimed).toBe(false);
    expect(again.run).toBeNull();
    expect(await repository.listRuns(job.jobId)).toHaveLength(1);
  });

  it("meaningful change triggers fanout with real counts", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    // Run once to establish the baseline snapshot...
    await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    // ...then a NEW bucket job sees a 3% move against that baseline.
    const nextJob = buildSharedJob({ createdAt: "2026-08-10T12:20:00.000Z" });
    await repository.enqueueJob({ ...nextJob, dueAt: "2026-08-10T12:20:00.000Z" });
    let fanoutCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: nextJob.jobId,
      repository,
      executors: executors({
        acquireContext: async () => ({
          ok: true,
          entries: [buildEntry({ price: 206, observedAt: "2026-08-10T12:20:00.000Z" })],
          activeState: null,
          providerStageCalled: false,
          reusedUpstreamResult: true,
        }),
        fanOutSharedChange: async () => {
          fanoutCalls += 1;
          return { ok: true, counts: { usersAffected: 2, jobsEnqueued: 2 } };
        },
      }),
      workerId: "w1",
      now: "2026-08-10T12:20:00.000Z",
    });
    expect(fanoutCalls).toBe(1);
    const fanout = run?.stageResults.find((entry) => entry.stage === "USER_FANOUT");
    expect(fanout?.status).toBe("RAN");
    expect(fanout?.counts).toEqual({ usersAffected: 2, jobsEnqueued: 2 });
  });

  it("provider outage fails honestly with bounded retries — never an all-clear, never fabricated results", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    let fanoutCalls = 0;
    const failing = executors({
      acquireContext: async () => ({
        ok: false,
        failure: { classification: "RETRYABLE", reasonCode: "provider-unavailable:quotes" },
      }),
      fanOutSharedChange: async () => {
        fanoutCalls += 1;
        return { ok: true, counts: {} };
      },
    });

    // Attempt 1 → FAILED run, job requeued PENDING with backoff.
    const first = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: failing,
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    expect(first.run?.status).toBe("FAILED");
    expect(first.run?.failure?.classification).toBe("RETRYABLE");
    expect(first.run?.retryScheduledAt).toBe("2026-08-10T12:05:00.000Z");
    expect((await repository.getJob(job.jobId))?.status).toBe("PENDING");

    // Attempts 2 and 3 → cap reached → terminal FAILED.
    await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: failing,
      workerId: "w1",
      now: "2026-08-10T12:05:00.000Z",
    });
    const third = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: failing,
      workerId: "w1",
      now: "2026-08-10T12:15:00.000Z",
    });
    expect(third.run?.reasonCodes).toContain("retry:attempt-cap-reached");
    expect((await repository.getJob(job.jobId))?.status).toBe("FAILED");
    expect(await repository.listRuns(job.jobId)).toHaveLength(3);

    // The outage never reached fanout and never minted an "all clear".
    expect(fanoutCalls).toBe(0);
    const fourth = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(),
      workerId: "w1",
      now: "2026-08-10T12:30:00.000Z",
    });
    expect(fourth.claimed).toBe(false);
  });

  it("a non-retryable failure terminates immediately", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildUserJob(ORCH_FIXTURE_NOW);
    await repository.enqueueJob(job);
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runUserPipeline: async () => ({
          ok: false,
          failure: { classification: "NON_RETRYABLE", reasonCode: "not-wired:user-pipeline" },
        }),
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    expect(run?.status).toBe("FAILED");
    expect(run?.retryScheduledAt).toBeNull();
    expect((await repository.getJob(job.jobId))?.status).toBe("FAILED");
  });

  it("a fanout-spawned user job skips cheap-watch re-gating and runs the pipeline exactly once", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildUserJob(ORCH_FIXTURE_NOW);
    await repository.enqueueJob(job);
    let pipelineCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return {
            ok: true,
            stageCounts: { SIGNAL_EVALUATION: { signalsEvaluated: 1 } },
            reusedUpstreamResult: true,
          };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    expect(pipelineCalls).toBe(1); // finite — no recursive Radar→Signal loop is possible
    expect(run?.stageResults.map((entry) => `${entry.stage}:${entry.status}`)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:SKIPPED",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:RAN",
      "RADAR_EVALUATION:RAN",
      "PERSIST_RESULTS:RAN",
    ]);
    expect(run?.stageResults[1].reasonCode).toBe("skip:shared-change-pre-established");
  });

  it("a PERIODIC heartbeat tick is a REAL check, not a bootstrap bypass — it runs cheap watch honestly and only skips heavy stages when the change class doesn't warrant them, still SUCCEEDED (Always-On Fix V1)", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let pipelineCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      // No prior snapshot exists in the repository, so cheap watch honestly
      // classifies this as BASELINE — which, unlike BOOTSTRAP, does NOT
      // bypass the heavy-stage gate (stage-plan.ts's `heavyWarranted`).
      executors: executors({
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(pipelineCalls).toBe(0); // heavy pipeline never fabricated/forced to run
    expect(run?.status).toBe("SUCCEEDED"); // still a genuine success — this IS what advances the heartbeat
    expect(run?.stageResults.map((entry) => `${entry.stage}:${entry.status}`)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:RAN", // real check — never skipped like a fanout job's pre-established change
      "INTELLIGENCE_FUSION:SKIPPED",
      "SIGNAL_EVALUATION:SKIPPED",
      "RADAR_EVALUATION:SKIPPED",
      "PERSIST_RESULTS:SKIPPED",
    ]);
  });

  // Full Portfolio Protection V1
  it("a quiet PERIODIC tick still runs the heavy pipeline when protection coverage is stale", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let pipelineCalls = 0;
    let freshnessCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
        checkProtectionFreshness: async () => {
          freshnessCalls += 1;
          return { stale: true, reasons: ["protection:stale-symbols=AAPL"] };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(freshnessCalls).toBe(1);
    expect(pipelineCalls).toBe(1); // stale protection coverage warranted the SAME heavy pipeline
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.reasonCodes).toContain("protection:stale-symbols=AAPL");
    expect(run?.stageResults.map((entry) => `${entry.stage}:${entry.status}`)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:RAN",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:RAN",
      "RADAR_EVALUATION:RAN",
      "PERSIST_RESULTS:RAN",
    ]);
  });

  it("a quiet PERIODIC tick with fresh protection coverage stays skipped — no fabricated heavy work", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let pipelineCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
        checkProtectionFreshness: async () => ({ stale: false, reasons: ["protection:all-owned-positions-fresh"] }),
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(pipelineCalls).toBe(0);
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.stageResults.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.status).toBe(
      "SKIPPED",
    );
  });

  it("a genuinely meaningful price change never wastes a protection-freshness read", async () => {
    const repository = createInMemoryOrchestrationRepository();
    await repository.saveSnapshot({
      scopeKey: snapshotScopeKey("user", "user-1", ["AAPL"]),
      entries: [buildEntry({ symbol: "AAPL", price: 100, changePercent: 0 })],
      capturedAt: "2026-08-10T11:00:00.000Z",
    });
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let freshnessCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        acquireContext: async () => ({
          ok: true,
          entries: [buildEntry({ symbol: "AAPL", price: 110, changePercent: 10 })], // >= URGENT threshold
          activeState: null,
          providerStageCalled: true,
          reusedUpstreamResult: false,
        }),
        checkProtectionFreshness: async () => {
          freshnessCalls += 1;
          return { stale: false, reasons: [] };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(freshnessCalls).toBe(0); // already heavy-warranted by price — no wasted read
    expect(run?.status).toBe("SUCCEEDED");
  });

  it("a missing checkProtectionFreshness executor degrades to fresh — zero behavior change for callers that don't inject it", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(), // no checkProtectionFreshness at all
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.stageResults.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.status).toBe(
      "SKIPPED",
    );
  });

  // Ultimate Pass Part 5 §10-14 -- Closed-Market Non-Price Reevaluation
  it("a quiet PERIODIC tick still runs the heavy pipeline when material, novel news is detected", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let pipelineCalls = 0;
    let newsCalls = 0;
    let receivedSinceBound: string | null | undefined;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
        checkNewsRelevance: async ({ previousSnapshotCapturedAt }) => {
          newsCalls += 1;
          receivedSinceBound = previousSnapshotCapturedAt;
          return { relevant: true, reasons: ["news-relevance:material-event:AAPL"] };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(newsCalls).toBe(1);
    expect(receivedSinceBound).toBeNull(); // no prior snapshot -- a genuine baseline, honestly threaded through as "no since bound" rather than fabricated
    expect(pipelineCalls).toBe(1); // material news warranted the SAME heavy pipeline
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.reasonCodes).toContain("news-relevance:material-event:AAPL");
    expect(run?.stageResults.map((entry) => `${entry.stage}:${entry.status}`)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:RAN",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:RAN",
      "RADAR_EVALUATION:RAN",
      "PERSIST_RESULTS:RAN",
    ]);
  });

  it("a quiet PERIODIC tick with no material news stays skipped -- no fabricated heavy work", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let pipelineCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
        checkNewsRelevance: async () => ({ relevant: false, reasons: ["news-relevance:no-material-news"] }),
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(pipelineCalls).toBe(0);
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.stageResults.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.status).toBe(
      "SKIPPED",
    );
  });

  it("a genuinely meaningful price change never wastes a news-relevance fetch", async () => {
    const repository = createInMemoryOrchestrationRepository();
    await repository.saveSnapshot({
      scopeKey: snapshotScopeKey("user", "user-1", ["AAPL"]),
      entries: [buildEntry({ symbol: "AAPL", price: 100, changePercent: 0 })],
      capturedAt: "2026-08-10T11:00:00.000Z",
    });
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let newsCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        acquireContext: async () => ({
          ok: true,
          entries: [buildEntry({ symbol: "AAPL", price: 110, changePercent: 10 })], // >= URGENT threshold
          activeState: null,
          providerStageCalled: true,
          reusedUpstreamResult: false,
        }),
        checkNewsRelevance: async () => {
          newsCalls += 1;
          return { relevant: false, reasons: [] };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(newsCalls).toBe(0); // already heavy-warranted by price -- no wasted fetch
    expect(run?.status).toBe("SUCCEEDED");
  });

  it("a missing checkNewsRelevance executor degrades to not-relevant -- zero behavior change for callers that don't inject it", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(), // no checkNewsRelevance at all
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.stageResults.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.status).toBe(
      "SKIPPED",
    );
  });

  it("a PERIODIC tick still runs the heavy pipeline when cheap watch finds a genuinely meaningful change", async () => {
    const repository = createInMemoryOrchestrationRepository();
    // Seed a prior snapshot so this run compares against it (not BASELINE).
    await repository.saveSnapshot({
      scopeKey: snapshotScopeKey("user", "user-1", ["AAPL"]),
      entries: [buildEntry({ symbol: "AAPL", price: 100, changePercent: 0 })],
      capturedAt: "2026-08-10T11:00:00.000Z",
    });
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    if (!job) throw new Error("test: failed to build periodic job");
    await repository.enqueueJob(job);

    let pipelineCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        acquireContext: async () => ({
          ok: true,
          entries: [buildEntry({ symbol: "AAPL", price: 130, changePercent: 30 })], // large jump vs. 100 baseline
          activeState: null,
          providerStageCalled: true,
          reusedUpstreamResult: false,
        }),
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(pipelineCalls).toBe(1);
    expect(run?.status).toBe("SUCCEEDED");
  });

  it("performs no network call with pure executors (no provider, no LLM, no Research)", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new Error("orchestration domain must never perform network I/O");
    }) as typeof fetch;
    try {
      const repository = createInMemoryOrchestrationRepository();
      const job = buildSharedJob();
      await repository.enqueueJob(job);
      const { run } = await executeOrchestrationJob({
        jobId: job.jobId,
        repository,
        executors: executors(),
        workerId: "w1",
        now: ORCH_FIXTURE_NOW,
      });
      expect(run?.status).toBe("SUCCEEDED");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("orchestration runner — GLOBAL_MARKET_SCAN dispatch", () => {
  it("bypasses ACQUIRE_CONTEXT/CHEAP_WATCH entirely — a single GLOBAL_MARKET_SCAN stage, RAN on success", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildGlobalMarketScanJob({ evaluatedAt: ORCH_FIXTURE_NOW });
    if (!job) throw new Error("test: failed to build job");
    await repository.enqueueJob(job);

    let scanCalls = 0;
    const { claimed, run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runGlobalMarketScan: async () => {
          scanCalls += 1;
          return { ok: true, counts: { universeSize: 10, filteredCount: 2 } };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(claimed).toBe(true);
    expect(scanCalls).toBe(1);
    expect(run?.status).toBe("SUCCEEDED");
    // ONLY the GLOBAL_MARKET_SCAN stage exists in the record — no
    // ACQUIRE_CONTEXT/CHEAP_WATCH stage is ever produced for this job type.
    expect(run?.stageResults.map((entry) => entry.stage)).toEqual(["GLOBAL_MARKET_SCAN"]);
    expect(run?.stageResults[0].status).toBe("RAN");
    expect(run?.stageResults[0].counts).toEqual({ universeSize: 10, filteredCount: 2 });
    expect((await repository.getJob(job.jobId))?.status).toBe("SUCCEEDED");
  });

  it("a scan failure fails the job honestly (FAILED stage, no fanout/user work) rather than skipping to success", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildGlobalMarketScanJob({ evaluatedAt: ORCH_FIXTURE_NOW });
    if (!job) throw new Error("test: failed to build job");
    await repository.enqueueJob(job);

    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runGlobalMarketScan: async () => ({
          ok: false,
          failure: { classification: "RETRYABLE", reasonCode: "provider-unavailable:scanner" },
        }),
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(run?.status).toBe("FAILED");
    expect(run?.stageResults).toEqual([
      expect.objectContaining({ stage: "GLOBAL_MARKET_SCAN", status: "FAILED" }),
    ]);
    // Retryable failure re-queues PENDING rather than terminally failing outright.
    expect((await repository.getJob(job.jobId))?.status).toBe("PENDING");
  });

  it("SHARED_CHEAP_WATCH/USER_EVALUATION dispatch is completely undisturbed by GLOBAL_MARKET_SCAN's existence", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors(),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    expect(run?.stageResults.map((entry) => entry.stage)).toEqual([
      "ACQUIRE_CONTEXT",
      "CHEAP_WATCH",
      "USER_FANOUT",
    ]);
  });
});

describe("orchestration runner — OUTCOME_EVALUATION dispatch", () => {
  it("bypasses ACQUIRE_CONTEXT/CHEAP_WATCH entirely — a single OUTCOME_EVALUATION stage, RAN on success", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildOutcomeEvaluationJob({ evaluatedAt: ORCH_FIXTURE_NOW });
    if (!job) throw new Error("test: failed to build job");
    await repository.enqueueJob(job);

    let evaluationCalls = 0;
    const { claimed, run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runOutcomeEvaluation: async () => {
          evaluationCalls += 1;
          return { ok: true, counts: { situationsEvaluated: 5, persisted: 5 } };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(claimed).toBe(true);
    expect(evaluationCalls).toBe(1);
    expect(run?.status).toBe("SUCCEEDED");
    expect(run?.stageResults.map((entry) => entry.stage)).toEqual(["OUTCOME_EVALUATION"]);
    expect(run?.stageResults[0].status).toBe("RAN");
    expect(run?.stageResults[0].counts).toEqual({ situationsEvaluated: 5, persisted: 5 });
    expect((await repository.getJob(job.jobId))?.status).toBe("SUCCEEDED");
  });

  it("an evaluation failure fails the job honestly rather than skipping to success", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildOutcomeEvaluationJob({ evaluatedAt: ORCH_FIXTURE_NOW });
    if (!job) throw new Error("test: failed to build job");
    await repository.enqueueJob(job);

    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        runOutcomeEvaluation: async () => ({
          ok: false,
          failure: {
            classification: "RETRYABLE",
            reasonCode: "provider-unavailable:outcome-evaluation",
          },
        }),
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(run?.status).toBe("FAILED");
    expect(run?.stageResults).toEqual([
      expect.objectContaining({ stage: "OUTCOME_EVALUATION", status: "FAILED" }),
    ]);
    expect((await repository.getJob(job.jobId))?.status).toBe("PENDING");
  });

  it("does not interfere with GLOBAL_MARKET_SCAN or SHARED_CHEAP_WATCH/USER_EVALUATION dispatch", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const scanJob = buildGlobalMarketScanJob({ evaluatedAt: ORCH_FIXTURE_NOW });
    if (!scanJob) throw new Error("test: failed to build job");
    await repository.enqueueJob(scanJob);
    const { run } = await executeOrchestrationJob({
      jobId: scanJob.jobId,
      repository,
      executors: executors(),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });
    expect(run?.stageResults.map((entry) => entry.stage)).toEqual(["GLOBAL_MARKET_SCAN"]);
  });
});

describe("runner × real engines (finite ordering, no history spam)", () => {
  it("repeated background evaluations settle: Signal → Radar once per run, zero history events when nothing changed", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const signalStore = new Map<string, SignalRecord>();
    const radarStore = new Map<string, RadarSituationRecord>();
    const eventCounts: { signal: number; radar: number }[] = [];

    const engineBackedExecutors = (now: string) =>
      executors({
        runUserPipeline: async () => {
          const fused = [buildRadarFusedSituation({ observedAt: now, effectiveAt: now })];
          const signalResult = evaluateSignalEngine(
            {
              situations: fused,
              fusionMeta: EMPTY_META,
              evaluatorSignals: [],
              holdings: [],
              watchlistSymbols: [],
              evaluatedAt: now,
            },
            Array.from(signalStore.values()),
          );
          for (const record of signalResult.records) signalStore.set(record.signalId, record);
          const radarResult = evaluateRadarEngine(
            {
              situations: fused,
              fusionMeta: EMPTY_META,
              evaluatorSignals: [],
              wavjorSignals: Array.from(signalStore.values()),
              holdings: [],
              watchlistSymbols: [],
              evaluatedAt: now,
            },
            Array.from(radarStore.values()),
          );
          for (const record of radarResult.records) {
            radarStore.set(record.radarSituationId, record);
          }
          eventCounts.push({
            signal: signalResult.historyEvents.length,
            radar: radarResult.historyEvents.length,
          });
          return {
            ok: true,
            stageCounts: {
              SIGNAL_EVALUATION: { historyEvents: signalResult.historyEvents.length },
              RADAR_EVALUATION: { historyEvents: radarResult.historyEvents.length },
            },
            reusedUpstreamResult: false,
          };
        },
      });

    const times = [
      "2026-08-10T12:00:00.000Z",
      "2026-08-10T13:30:00.000Z",
      "2026-08-10T15:00:00.000Z",
    ];
    for (const now of times) {
      const job = buildUserJob(now);
      await repository.enqueueJob(job);
      const { run } = await executeOrchestrationJob({
        jobId: job.jobId,
        repository,
        executors: engineBackedExecutors(now),
        workerId: "w1",
        now,
      });
      expect(run?.status).toBe("SUCCEEDED");
    }

    // Run 1: creation events. Run 2: stabilization/link-change events.
    // Run 3: fully settled — ZERO new history in either engine.
    expect(eventCounts).toHaveLength(3);
    expect(eventCounts[0].signal).toBeGreaterThan(0);
    expect(eventCounts[0].radar).toBeGreaterThan(0);
    expect(eventCounts[2]).toEqual({ signal: 0, radar: 0 });
  });

  it("provider failure leaves engine state completely untouched — no resolved Radar, no fabricated Signal", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const signalStore = new Map<string, SignalRecord>();
    const radarStore = new Map<string, RadarSituationRecord>();
    let pipelineCalls = 0;

    const job = buildUserJob(ORCH_FIXTURE_NOW);
    await repository.enqueueJob(job);
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: executors({
        acquireContext: async () => ({
          ok: false,
          failure: { classification: "RETRYABLE", reasonCode: "provider-unavailable:quotes" },
        }),
        runUserPipeline: async () => {
          pipelineCalls += 1;
          return { ok: true, stageCounts: {}, reusedUpstreamResult: false };
        },
      }),
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
    });

    expect(run?.status).toBe("FAILED");
    expect(pipelineCalls).toBe(0);
    expect(signalStore.size).toBe(0);
    expect(radarStore.size).toBe(0);
  });
});
