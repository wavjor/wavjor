import { describe, expect, it, vi } from "vitest";

/**
 * `service.ts` statically imports `persistence.ts` (server-only Supabase
 * wiring) and `@/lib/market-data` — both mocked so no real client/provider
 * is ever constructed; every test injects an in-memory repository and
 * explicit executors or relies on the mocked quote source.
 */
vi.mock("@/features/background-orchestration/persistence", () => ({
  getOrchestrationRepository: vi.fn(async () => {
    throw new Error("real persistence must not be reached from tests");
  }),
  getAffinityProvider: vi.fn(async () => {
    throw new Error("real affinity must not be reached from tests");
  }),
}));
vi.mock("@/lib/market-data", () => ({
  getQuotes: vi.fn(async (symbols: string[]) => {
    const map = new Map();
    for (const symbol of symbols) {
      map.set(symbol, {
        symbol,
        name: symbol,
        price: 200,
        changePercent: 0.5,
        currency: "USD",
        sentiment: "neutral",
        isSimulated: false,
      });
    }
    return map;
  }),
}));

import {
  createProductionExecutors,
  runDueOrchestration,
  scheduleSharedCheapWatch,
  scheduleSharedCheapWatchFromTrackedUniverse,
} from "@/features/background-orchestration/service";
import { createInMemoryOrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import { createInMemoryAffinityProvider } from "@/features/background-orchestration/fanout";
import {
  buildAffinities,
  buildEntry,
  ORCH_FIXTURE_NOW,
} from "@/features/background-orchestration/test-fixtures";

const NEXT = "2026-08-10T12:20:00.000Z";

describe("background orchestration service", () => {
  it("schedules shared cheap-watch jobs idempotently", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const first = await scheduleSharedCheapWatch({
      symbols: ["AAPL", "MSFT"],
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
    });
    expect(first.enqueued).toBe(true);
    const duplicate = await scheduleSharedCheapWatch({
      symbols: ["msft", "aapl"], // same logical intent
      evaluatedAt: "2026-08-10T12:10:00.000Z", // same bucket
      repository,
    });
    expect(duplicate.enqueued).toBe(false);
    expect(duplicate.jobId).toBe(first.jobId);
    expect(duplicate.reason).toBe("duplicate-idempotency-key");
  });

  it("runs a full shared tick end-to-end: baseline, then meaningful change fans out DEFERRED user jobs while the user pipeline is unwired", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());

    // Tick 1 — establishes the baseline.
    await scheduleSharedCheapWatch({
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
    });
    const tick1 = await runDueOrchestration({
      workerId: "w1",
      now: ORCH_FIXTURE_NOW,
      repository,
      executors: createProductionExecutors({ repository, affinityProvider, now: ORCH_FIXTURE_NOW }),
    });
    expect(tick1.dueJobs).toBe(1);
    expect(tick1.results[0].run?.status).toBe("SUCCEEDED");

    // Tick 2 — a 3% move against the stored baseline fans out.
    await scheduleSharedCheapWatch({ symbols: ["AAPL"], evaluatedAt: NEXT, repository });
    const movedExecutors = createProductionExecutors({ repository, affinityProvider, now: NEXT });
    const tick2 = await runDueOrchestration({
      workerId: "w1",
      now: NEXT,
      repository,
      executors: {
        ...movedExecutors,
        acquireContext: async () => ({
          ok: true,
          entries: [buildEntry({ price: 206, observedAt: NEXT })],
          activeState: null,
          providerStageCalled: false,
          reusedUpstreamResult: true,
        }),
      },
    });
    const fanoutStage = tick2.results[0].run?.stageResults.find(
      (entry) => entry.stage === "USER_FANOUT",
    );
    expect(fanoutStage?.status).toBe("RAN");
    expect(fanoutStage?.counts.usersAffected).toBe(2);
    expect(fanoutStage?.counts.jobsEnqueued).toBe(2);

    // User jobs exist but are DEFERRED — honest "awaiting user-pipeline
    // wiring", never PENDING work doomed to fail, and never silently run.
    const deferred = await repository.listJobs({ status: "DEFERRED" });
    expect(deferred).toHaveLength(2);
    expect(new Set(deferred.map((job) => job.userId)).size).toBe(2);
    expect(new Set(deferred.map((job) => job.sharedChangeKey)).size).toBe(1);
    const tick3 = await runDueOrchestration({ workerId: "w1", now: NEXT, repository });
    expect(tick3.dueJobs).toBe(0); // DEFERRED jobs are not selected
  });

  it("reports repository unavailability honestly instead of pretending an empty tick succeeded", async () => {
    const result = await runDueOrchestration({ workerId: "w1", now: ORCH_FIXTURE_NOW });
    expect(result.warnings).toContain("repository-unavailable");
    expect(result.dueJobs).toBe(0);
  });

  it("production acquireContext maps quotes through the existing shared market-data path", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const executors = createProductionExecutors({
      repository,
      affinityProvider: createInMemoryAffinityProvider([]),
      now: ORCH_FIXTURE_NOW,
    });
    await scheduleSharedCheapWatch({
      symbols: ["AAPL"],
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
    });
    const jobs = await repository.listJobs({ status: "PENDING" });
    const acquired = await executors.acquireContext(jobs[0]);
    expect(acquired.ok).toBe(true);
    if (acquired.ok) {
      expect(acquired.entries[0].symbol).toBe("AAPL");
      expect(acquired.providerStageCalled).toBe(true);
    }
  });
});

describe("scheduleSharedCheapWatchFromTrackedUniverse", () => {
  it("schedules a real shared cheap-watch job over the resolved universe", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleSharedCheapWatchFromTrackedUniverse({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveUniverse: async () => ["AAPL", "TSLA"],
    });
    expect(result).toMatchObject({ enqueued: true, reason: "enqueued", symbolCount: 2 });
    const jobs = await repository.listJobs({ status: "PENDING" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0].jobType).toBe("SHARED_CHEAP_WATCH");
    expect(jobs[0].symbols).toEqual(["AAPL", "TSLA"]);
  });

  it("an empty universe (no one tracks anything yet) is a valid non-error — never fabricates symbols", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleSharedCheapWatchFromTrackedUniverse({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveUniverse: async () => [],
    });
    expect(result).toEqual({
      jobId: null,
      enqueued: false,
      reason: "no-tracked-symbols",
      symbolCount: 0,
    });
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(0);
  });

  it("a universe-resolution failure degrades safely — never throws, never enqueues", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleSharedCheapWatchFromTrackedUniverse({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveUniverse: async () => {
        throw new Error("db outage");
      },
    });
    expect(result).toEqual({
      jobId: null,
      enqueued: false,
      reason: "universe-unavailable",
      symbolCount: 0,
    });
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(0);
  });

  it("repeated calls within the same bucket dedupe to one job (reuses scheduleSharedCheapWatch's existing idempotency)", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const first = await scheduleSharedCheapWatchFromTrackedUniverse({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveUniverse: async () => ["AAPL"],
    });
    const second = await scheduleSharedCheapWatchFromTrackedUniverse({
      evaluatedAt: "2026-08-10T12:05:00.000Z", // same 15-minute bucket
      repository,
      resolveUniverse: async () => ["AAPL"],
    });
    expect(first.enqueued).toBe(true);
    expect(second.enqueued).toBe(false);
    expect(second.reason).toBe("duplicate-idempotency-key");
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(1);
  });
});
