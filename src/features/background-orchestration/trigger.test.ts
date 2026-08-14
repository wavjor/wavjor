import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `trigger.ts` reads `serverEnv.ORCHESTRATION_INTERNAL_SECRET` and delegates
 * to `runDueOrchestration` — both mocked so authorization tests never
 * depend on real environment variables and invocation tests never touch
 * real Supabase/persistence.
 */
vi.mock("@/lib/env.server", () => ({
  serverEnv: { ORCHESTRATION_INTERNAL_SECRET: "correct-internal-secret" as string | undefined },
}));
vi.mock("@/features/background-orchestration/service", () => ({
  runDueOrchestration: vi.fn(),
  scheduleSharedCheapWatchFromTrackedUniverse: vi.fn(),
  scheduleGlobalMarketScan: vi.fn(),
  scheduleOutcomeEvaluation: vi.fn(),
  schedulePeriodicUserEvaluation: vi.fn(),
}));

import { serverEnv } from "@/lib/env.server";
import {
  runDueOrchestration,
  scheduleSharedCheapWatchFromTrackedUniverse,
  scheduleGlobalMarketScan,
  scheduleOutcomeEvaluation,
  schedulePeriodicUserEvaluation,
} from "@/features/background-orchestration/service";
import {
  extractOrchestrationSecret,
  isAuthorizedOrchestrationTrigger,
  MAX_JOBS_PER_ORCHESTRATION_TRIGGER,
  runOrchestrationTrigger,
} from "@/features/background-orchestration/trigger";
import { createInMemoryOrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import { buildSharedCheapWatchJob } from "@/features/background-orchestration/scheduler-policy";
import type { OrchestrationStageExecutors } from "@/features/background-orchestration/runner";

const mockedRunDueOrchestration = vi.mocked(runDueOrchestration);
const mockedScheduleSharedWatch = vi.mocked(scheduleSharedCheapWatchFromTrackedUniverse);
const mockedScheduleGlobalScan = vi.mocked(scheduleGlobalMarketScan);
const mockedScheduleOutcomeEval = vi.mocked(scheduleOutcomeEvaluation);
const mockedSchedulePeriodicUserEval = vi.mocked(schedulePeriodicUserEvaluation);

beforeEach(() => {
  serverEnv.ORCHESTRATION_INTERNAL_SECRET = "correct-internal-secret";
  mockedRunDueOrchestration.mockReset();
  mockedRunDueOrchestration.mockResolvedValue({
    evaluatedAt: "2026-08-10T12:00:00.000Z",
    dueJobs: 0,
    results: [],
    warnings: [],
  });
  mockedScheduleSharedWatch.mockReset();
  mockedScheduleSharedWatch.mockResolvedValue({
    jobId: null,
    enqueued: false,
    reason: "no-tracked-symbols",
    symbolCount: 0,
  });
  mockedScheduleGlobalScan.mockReset();
  mockedScheduleGlobalScan.mockResolvedValue({
    jobId: null,
    enqueued: false,
    reason: "invalid-schedule-input",
  });
  mockedScheduleOutcomeEval.mockReset();
  mockedScheduleOutcomeEval.mockResolvedValue({
    jobId: null,
    enqueued: false,
    reason: "invalid-schedule-input",
  });
  mockedSchedulePeriodicUserEval.mockReset();
  mockedSchedulePeriodicUserEval.mockResolvedValue({
    eligibleUsers: 0,
    skippedRecent: 0,
    enqueued: 0,
    failed: 0,
  });
});

describe("isAuthorizedOrchestrationTrigger", () => {
  it("rejects a missing secret", () => {
    expect(isAuthorizedOrchestrationTrigger(null)).toBe(false);
  });

  it("rejects a wrong secret", () => {
    expect(isAuthorizedOrchestrationTrigger("guessed-secret")).toBe(false);
  });

  it("authorizes the exact configured secret", () => {
    expect(isAuthorizedOrchestrationTrigger("correct-internal-secret")).toBe(true);
  });

  it("fails closed when no secret is configured at all — never 'open' in any environment", () => {
    serverEnv.ORCHESTRATION_INTERNAL_SECRET = undefined;
    expect(isAuthorizedOrchestrationTrigger("correct-internal-secret")).toBe(false);
    expect(isAuthorizedOrchestrationTrigger(null)).toBe(false);
  });

  it("extracts the secret from the dedicated header, nothing else", () => {
    const withHeader = new Request("http://localhost/api/internal/orchestration/run", {
      method: "POST",
      headers: { "x-orchestration-secret": "correct-internal-secret" },
    });
    expect(extractOrchestrationSecret(withHeader)).toBe("correct-internal-secret");
    const withoutHeader = new Request("http://localhost/api/internal/orchestration/run", {
      method: "POST",
    });
    expect(extractOrchestrationSecret(withoutHeader)).toBeNull();
  });
});

describe("runOrchestrationTrigger", () => {
  it("invokes the orchestration service and returns a compact summary", async () => {
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 2,
      results: [
        { claimed: true, run: { status: "SUCCEEDED" } as never },
        { claimed: true, run: { status: "FAILED" } as never },
      ],
      warnings: [],
    });
    const summary = await runOrchestrationTrigger();
    expect(summary).toEqual({ processed: 2, succeeded: 1, failed: 1, deferred: 0 });
  });

  it("accepts no user-controlled userId/job payload — always processes globally due work", async () => {
    await runOrchestrationTrigger();
    const callArgs = mockedRunDueOrchestration.mock.calls[0][0];
    expect(callArgs).not.toHaveProperty("userId");
    expect(callArgs).not.toHaveProperty("jobId");
  });

  it("bounds execution to the centralized per-invocation limit", async () => {
    await runOrchestrationTrigger();
    const callArgs = mockedRunDueOrchestration.mock.calls[0][0];
    expect(callArgs.limit).toBe(MAX_JOBS_PER_ORCHESTRATION_TRIGGER);
    expect(MAX_JOBS_PER_ORCHESTRATION_TRIGGER).toBeGreaterThan(0);
  });

  it("counts a not-claimed (lost the claim race) result as deferred, never as a silent success or failure", async () => {
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 1,
      results: [{ claimed: false, run: null }],
      warnings: [],
    });
    const summary = await runOrchestrationTrigger();
    expect(summary).toEqual({ processed: 1, succeeded: 0, failed: 0, deferred: 1 });
  });

  it("the response summary exposes only compact operational counts — no credentials, payloads, or stack traces", async () => {
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 1,
      results: [{ claimed: true, run: { status: "SUCCEEDED" } as never }],
      warnings: [],
    });
    const summary = await runOrchestrationTrigger();
    expect(Object.keys(summary).sort()).toEqual(["deferred", "failed", "processed", "succeeded"]);
  });
});

describe("runOrchestrationTrigger — Shared Cheap Watch activation", () => {
  it("asks for shared-watch scheduling before processing due work, sharing one clock", async () => {
    const calls: string[] = [];
    mockedScheduleSharedWatch.mockImplementation(async () => {
      calls.push("scheduleSharedWatch");
      return { jobId: "job-x", enqueued: true, reason: "enqueued", symbolCount: 3 };
    });
    mockedRunDueOrchestration.mockImplementation(async () => {
      calls.push("runDueOrchestration");
      return { evaluatedAt: "2026-08-10T12:00:00.000Z", dueJobs: 0, results: [], warnings: [] };
    });

    await runOrchestrationTrigger({ now: "2026-08-10T12:00:00.000Z" });

    expect(calls).toEqual(["scheduleSharedWatch", "runDueOrchestration"]);
    expect(mockedScheduleSharedWatch).toHaveBeenCalledWith({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      repository: undefined,
    });
    expect(mockedRunDueOrchestration.mock.calls[0][0].now).toBe("2026-08-10T12:00:00.000Z");
  });

  it("a shared-watch scheduling failure never blocks processing of already-due work", async () => {
    mockedScheduleSharedWatch.mockRejectedValue(new Error("universe query exploded"));
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 1,
      results: [{ claimed: true, run: { status: "SUCCEEDED" } as never }],
      warnings: [],
    });

    const summary = await runOrchestrationTrigger();

    expect(summary).toEqual({ processed: 1, succeeded: 1, failed: 0, deferred: 0 });
    expect(mockedRunDueOrchestration).toHaveBeenCalled();
  });

  it("also asks for global-market-scan scheduling, independently of shared-watch scheduling", async () => {
    mockedScheduleGlobalScan.mockResolvedValue({
      jobId: "job-scan",
      enqueued: true,
      reason: "enqueued",
    });

    await runOrchestrationTrigger({ now: "2026-08-10T12:00:00.000Z" });

    expect(mockedScheduleGlobalScan).toHaveBeenCalledWith({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      repository: undefined,
    });
  });

  it("a global-market-scan scheduling failure never blocks processing of already-due work", async () => {
    mockedScheduleGlobalScan.mockRejectedValue(new Error("scan scheduling exploded"));
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 1,
      results: [{ claimed: true, run: { status: "SUCCEEDED" } as never }],
      warnings: [],
    });

    const summary = await runOrchestrationTrigger();

    expect(summary).toEqual({ processed: 1, succeeded: 1, failed: 0, deferred: 0 });
    expect(mockedRunDueOrchestration).toHaveBeenCalled();
  });

  it("also asks for outcome-evaluation scheduling, independently of shared-watch/global-scan scheduling", async () => {
    mockedScheduleOutcomeEval.mockResolvedValue({
      jobId: "job-outcome",
      enqueued: true,
      reason: "enqueued",
    });

    await runOrchestrationTrigger({ now: "2026-08-10T12:00:00.000Z" });

    expect(mockedScheduleOutcomeEval).toHaveBeenCalledWith({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      repository: undefined,
    });
  });

  it("an outcome-evaluation scheduling failure never blocks processing of already-due work", async () => {
    mockedScheduleOutcomeEval.mockRejectedValue(new Error("outcome scheduling exploded"));
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 1,
      results: [{ claimed: true, run: { status: "SUCCEEDED" } as never }],
      warnings: [],
    });

    const summary = await runOrchestrationTrigger();

    expect(summary).toEqual({ processed: 1, succeeded: 1, failed: 0, deferred: 0 });
    expect(mockedRunDueOrchestration).toHaveBeenCalled();
  });

  it("also asks for periodic user-evaluation heartbeat scheduling, independently of the other three paths (Always-On Fix V1)", async () => {
    mockedSchedulePeriodicUserEval.mockResolvedValue({
      eligibleUsers: 3,
      skippedRecent: 1,
      enqueued: 2,
      failed: 0,
    });

    await runOrchestrationTrigger({ now: "2026-08-10T12:00:00.000Z" });

    expect(mockedSchedulePeriodicUserEval).toHaveBeenCalledWith({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      repository: undefined,
    });
  });

  it("a periodic user-evaluation scheduling failure never blocks processing of already-due work", async () => {
    mockedSchedulePeriodicUserEval.mockRejectedValue(new Error("periodic scheduling exploded"));
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 1,
      results: [{ claimed: true, run: { status: "SUCCEEDED" } as never }],
      warnings: [],
    });

    const summary = await runOrchestrationTrigger();

    expect(summary).toEqual({ processed: 1, succeeded: 1, failed: 0, deferred: 0 });
    expect(mockedRunDueOrchestration).toHaveBeenCalled();
  });

  it("the response contract is unchanged by shared-watch activation — still exactly the compact 4 fields", async () => {
    mockedScheduleSharedWatch.mockResolvedValue({
      jobId: "job-x",
      enqueued: true,
      reason: "enqueued",
      symbolCount: 5,
    });
    mockedRunDueOrchestration.mockResolvedValue({
      evaluatedAt: "2026-08-10T12:00:00.000Z",
      dueJobs: 0,
      results: [],
      warnings: [],
    });
    const summary = await runOrchestrationTrigger();
    expect(Object.keys(summary).sort()).toEqual(["deferred", "failed", "processed", "succeeded"]);
  });
});

describe("runOrchestrationTrigger — concurrency safety (real claim semantics)", () => {
  it("two concurrent invocations against the same due job never double-execute it", async () => {
    // Bypasses the mocked service module for this one test to exercise the
    // REAL runDueOrchestration + in-memory repository's atomic claim/lease,
    // proving the trigger adds no locking of its own and needs none.
    const { runDueOrchestration: realRunDueOrchestration } = await vi.importActual<
      typeof import("@/features/background-orchestration/service")
    >("@/features/background-orchestration/service");
    mockedRunDueOrchestration.mockImplementation(realRunDueOrchestration);

    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedCheapWatchJob({
      symbols: ["AAPL"],
      evaluatedAt: "2026-08-10T12:00:00.000Z",
    });
    if (!job) throw new Error("test: failed to build job");
    await repository.enqueueJob(job);

    const executors: OrchestrationStageExecutors = {
      acquireContext: async () => ({
        ok: true,
        entries: [],
        activeState: null,
        providerStageCalled: false,
        reusedUpstreamResult: false,
      }),
      fanOutSharedChange: async () => ({ ok: true, counts: {} }),
      runUserPipeline: async () => ({ ok: true, stageCounts: {}, reusedUpstreamResult: false }),
      runGlobalMarketScan: async () => ({ ok: true, counts: {} }),
      runOutcomeEvaluation: async () => ({ ok: true, counts: {} }),
    };

    const [first, second] = await Promise.all([
      runOrchestrationTrigger({
        workerId: "w1",
        now: "2026-08-10T12:00:00.000Z",
        repository,
        executors,
      }),
      runOrchestrationTrigger({
        workerId: "w2",
        now: "2026-08-10T12:00:00.000Z",
        repository,
        executors,
      }),
    ]);

    // Exactly one succeeded claim across both invocations — the other
    // either saw nothing due yet, or lost the atomic claim race
    // (deferred) — never two successful runs of the same job.
    const totalSucceeded = first.succeeded + second.succeeded;
    const totalDeferred = first.deferred + second.deferred;
    expect(totalSucceeded).toBe(1);
    expect(totalSucceeded + totalDeferred).toBe(first.processed + second.processed);
    expect(await repository.listRuns(job.jobId)).toHaveLength(1);
  });
});
