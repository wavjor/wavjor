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
}));

import { serverEnv } from "@/lib/env.server";
import { runDueOrchestration } from "@/features/background-orchestration/service";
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

beforeEach(() => {
  serverEnv.ORCHESTRATION_INTERNAL_SECRET = "correct-internal-secret";
  mockedRunDueOrchestration.mockReset();
  mockedRunDueOrchestration.mockResolvedValue({
    evaluatedAt: "2026-08-10T12:00:00.000Z",
    dueJobs: 0,
    results: [],
    warnings: [],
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
