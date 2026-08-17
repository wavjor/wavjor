import { beforeEach, describe, expect, it, vi } from "vitest";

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
  // Defaults to enabled so pre-existing scheduling tests (which don't
  // exercise the flag gate itself) keep their original behavior; the
  // dedicated feature-flag-gating tests below inject `isScannerEnabled`
  // explicitly and never rely on this default.
  resolveGlobalScannerFlagForProduction: vi.fn(async () => true),
  // Defaults to empty so pre-existing tests that don't exercise
  // runOutcomeEvaluation keep their original behavior; the dedicated
  // outcome-evaluation tests below inject `resolveOutcomeEvaluationSituations`
  // explicitly.
  resolveOutcomeEvaluationSituationsForProduction: vi.fn(async () => []),
  getOutcomeEvaluationRepositoryForProduction: vi.fn(async () => {
    throw new Error("real outcome-evaluation persistence must not be reached from tests");
  }),
  resolveEligibleUsersForPeriodicEvaluationForProduction: vi.fn(async () => {
    throw new Error("real eligible-user resolution must not be reached from tests");
  }),
  listRecentlySucceededUserIdsForProduction: vi.fn(async () => {
    throw new Error("real recency check must not be reached from tests");
  }),
  resolveBootstrapSymbolsForUser: vi.fn(async () => {
    throw new Error("real symbol resolution must not be reached from tests");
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
  createCryptoFetchCycleMetrics: () => ({
    attempted: 0,
    firstPassSuccess: 0,
    retryRecovered: 0,
    finalFailure: 0,
    failuresByCategory: {},
  }),
}));
const mockRunMarketScanner = vi.fn();
vi.mock("@/features/market-scanner/service", () => ({
  runMarketScanner: (...args: unknown[]) => mockRunMarketScanner(...args),
}));
const mockRunOutcomeEvaluationEngine = vi.fn();
vi.mock("@/features/outcome-evaluation/service", () => ({
  runOutcomeEvaluation: (...args: unknown[]) => mockRunOutcomeEvaluationEngine(...args),
}));

import {
  createProductionExecutors,
  runDueOrchestration,
  scheduleSharedCheapWatch,
  scheduleSharedCheapWatchFromTrackedUniverse,
  scheduleGlobalMarketScan,
  scheduleOutcomeEvaluation,
  schedulePeriodicUserEvaluation,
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

describe("scheduleGlobalMarketScan", () => {
  it("enqueues a shared-scope GLOBAL_MARKET_SCAN job with no symbols and no userId", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleGlobalMarketScan({ evaluatedAt: ORCH_FIXTURE_NOW, repository });
    expect(result.enqueued).toBe(true);
    const jobs = await repository.listJobs({ status: "PENDING" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      jobType: "GLOBAL_MARKET_SCAN",
      scopeKind: "shared",
      userId: null,
      symbols: [],
    });
  });

  it("dedupes within its OWN 20-minute bucket, independent of SHARED_CHEAP_WATCH's 15-minute bucket", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const first = await scheduleGlobalMarketScan({ evaluatedAt: ORCH_FIXTURE_NOW, repository });
    // 15 minutes later — still inside the SAME 20-minute global-scan bucket,
    // but would already be a NEW bucket under SHARED_CHEAP_WATCH's cadence.
    const second = await scheduleGlobalMarketScan({
      evaluatedAt: "2026-08-10T12:15:00.000Z",
      repository,
    });
    expect(first.enqueued).toBe(true);
    expect(second.enqueued).toBe(false);
    expect(second.reason).toBe("duplicate-idempotency-key");

    // 20 minutes later — a genuinely new global-scan bucket.
    const third = await scheduleGlobalMarketScan({
      evaluatedAt: "2026-08-10T12:20:00.000Z",
      repository,
    });
    expect(third.enqueued).toBe(true);
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(2);
  });

  it("Stage 0 — the flag disabled (or missing) never enqueues the job at all", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleGlobalMarketScan({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      isScannerEnabled: async () => false,
    });
    expect(result).toEqual({ jobId: null, enqueued: false, reason: "feature-disabled" });
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(0);
  });

  it("Stage 1+ — the flag enabled enqueues normally", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleGlobalMarketScan({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      isScannerEnabled: async () => true,
    });
    expect(result.enqueued).toBe(true);
  });

  it("a flag-check failure fails closed — never enqueues on an evaluation error", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleGlobalMarketScan({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      isScannerEnabled: async () => {
        throw new Error("flag table unavailable");
      },
    });
    expect(result).toEqual({ jobId: null, enqueued: false, reason: "feature-disabled" });
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(0);
  });
});

describe("createProductionExecutors — runGlobalMarketScan", () => {
  beforeEach(() => {
    mockRunMarketScanner.mockReset();
  });

  it("dispatches to runMarketScanner and reports honest, non-user counts", async () => {
    mockRunMarketScanner.mockResolvedValue({
      candidates: [{ symbol: "NVDA" }, { symbol: "TSLA" }],
      universeSize: 50,
      filteredCount: 2,
      enrichedCount: 2,
      evaluatedAt: ORCH_FIXTURE_NOW,
      persisted: true,
      warnings: [],
    });
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
    });
    const job = (await scheduleGlobalMarketScan({ evaluatedAt: ORCH_FIXTURE_NOW, repository }))
      .jobId;
    const jobs = await repository.listJobs({ status: "PENDING" });
    const result = await executors.runGlobalMarketScan(jobs[0]);
    expect(job).toBe(jobs[0].jobId);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.counts).toEqual({
        universeSize: 50,
        filteredCount: 2,
        enrichedCount: 2,
        candidatesPersisted: 2,
        cryptoTier2Attempted: 0,
        cryptoTier2FirstPassSuccess: 0,
        cryptoTier2RetryRecovered: 0,
        cryptoTier2FinalFailure: 0,
      });
      // No user-shaped keys (userId, holdings, watchlist, ...) anywhere in the reported counts.
      expect(Object.keys(result.counts).some((key) => /user/i.test(key))).toBe(false);
    }
    // Radar Crypto Coverage Expansion — `fetchUniverse` is now also passed
    // (a fresh closure over `evaluatedAt` each call, so not a stable
    // reference to assert equality against) to layer TIER 2 rotating
    // crypto discovery on top of the default universe fetcher.
    expect(mockRunMarketScanner).toHaveBeenCalledWith({
      evaluatedAt: ORCH_FIXTURE_NOW,
      fetchUniverse: expect.any(Function),
    });
  });

  it("fails closed (RETRYABLE) on a genuine provider throw — never fabricates an empty-but-successful scan", async () => {
    mockRunMarketScanner.mockRejectedValue(new Error("provider outage"));
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
    });
    const job = await scheduleGlobalMarketScan({ evaluatedAt: ORCH_FIXTURE_NOW, repository });
    const jobs = await repository.listJobs({ status: "PENDING" });
    expect(job.enqueued).toBe(true);
    const result = await executors.runGlobalMarketScan(jobs[0]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.classification).toBe("RETRYABLE");
    }
  });

  it("an honestly-empty scan (zero qualifying candidates) is still ok:true, never a failure", async () => {
    mockRunMarketScanner.mockResolvedValue({
      candidates: [],
      universeSize: 30,
      filteredCount: 0,
      enrichedCount: 0,
      evaluatedAt: ORCH_FIXTURE_NOW,
      persisted: true,
      warnings: [],
    });
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
    });
    const result = await executors.runGlobalMarketScan({
      jobId: "job:GLOBAL_MARKET_SCAN:shared:shared:x:b1",
    } as never);
    expect(result.ok).toBe(true);
  });
});

describe("scheduleOutcomeEvaluation", () => {
  it("enqueues a shared-scope OUTCOME_EVALUATION job with no symbols and no userId — no feature-flag gate", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleOutcomeEvaluation({ evaluatedAt: ORCH_FIXTURE_NOW, repository });
    expect(result.enqueued).toBe(true);
    const jobs = await repository.listJobs({ status: "PENDING" });
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      jobType: "OUTCOME_EVALUATION",
      scopeKind: "shared",
      userId: null,
      symbols: [],
    });
  });

  it("dedupes within its OWN 24-hour bucket", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const first = await scheduleOutcomeEvaluation({ evaluatedAt: ORCH_FIXTURE_NOW, repository });
    const second = await scheduleOutcomeEvaluation({
      evaluatedAt: "2026-08-10T20:00:00.000Z", // same day
      repository,
    });
    expect(first.enqueued).toBe(true);
    expect(second.enqueued).toBe(false);
    expect(second.reason).toBe("duplicate-idempotency-key");

    const third = await scheduleOutcomeEvaluation({
      evaluatedAt: "2026-08-11T13:00:00.000Z", // next day
      repository,
    });
    expect(third.enqueued).toBe(true);
  });
});

describe("createProductionExecutors — runOutcomeEvaluation", () => {
  beforeEach(() => {
    mockRunOutcomeEvaluationEngine.mockReset();
  });

  it("gathers situations, runs the real engine, and reports honest counts", async () => {
    mockRunOutcomeEvaluationEngine.mockResolvedValue({
      evaluations: [{ status: "RESOLVED" }, { status: "PENDING" }, { status: "INSUFFICIENT_DATA" }],
      persisted: true,
      warnings: [],
    });
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const situation = { radarSituationId: "radar:1", symbol: "AAPL" } as never;
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
      resolveOutcomeEvaluationSituations: async () => [situation],
      resolveOutcomeEvaluationRepository: async () => ({}) as never,
    });
    const result = await executors.runOutcomeEvaluation({} as never);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.counts).toEqual({
        situationsEvaluated: 3,
        persisted: 3,
        resolved: 1,
        pending: 1,
      });
    }
    expect(mockRunOutcomeEvaluationEngine).toHaveBeenCalledWith(
      expect.objectContaining({ situations: [situation], now: ORCH_FIXTURE_NOW }),
    );
  });

  it("zero situations to evaluate is an honest, cheap ok:true — never calls the engine at all", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
      resolveOutcomeEvaluationSituations: async () => [],
    });
    const result = await executors.runOutcomeEvaluation({} as never);
    expect(result).toEqual({ ok: true, counts: { situationsEvaluated: 0, persisted: 0 } });
    expect(mockRunOutcomeEvaluationEngine).not.toHaveBeenCalled();
  });

  it("fails closed (RETRYABLE) on a genuine situation-gathering throw", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
      resolveOutcomeEvaluationSituations: async () => {
        throw new Error("radar_situations query failed");
      },
    });
    const result = await executors.runOutcomeEvaluation({} as never);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure.classification).toBe("RETRYABLE");
  });

  it("a non-persisted engine result (degraded store) is still ok:true — measurement succeeded even if the write didn't", async () => {
    mockRunOutcomeEvaluationEngine.mockResolvedValue({
      evaluations: [{ status: "PENDING" }],
      persisted: false,
      warnings: ["persistence-failed"],
    });
    const repository = createInMemoryOrchestrationRepository();
    const affinityProvider = createInMemoryAffinityProvider(buildAffinities());
    const executors = createProductionExecutors({
      repository,
      affinityProvider,
      now: ORCH_FIXTURE_NOW,
      resolveOutcomeEvaluationSituations: async () => [{ radarSituationId: "radar:1" } as never],
      resolveOutcomeEvaluationRepository: async () => ({}) as never,
    });
    const result = await executors.runOutcomeEvaluation({} as never);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.counts.persisted).toBe(0);
  });
});

describe("schedulePeriodicUserEvaluation (Always-On Fix V1)", () => {
  it("enqueues a periodic job for every eligible user with no recent success", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await schedulePeriodicUserEvaluation({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveEligibleUsers: async () => ({ userIds: ["user-1", "user-2"], nextCursor: "user-2" }),
      resolveRecentlySucceeded: async () => new Set(),
      resolveSymbols: async () => ({ ok: true, symbols: ["AAPL"] }),
    });
    expect(result).toEqual({ eligibleUsers: 2, skippedRecent: 0, enqueued: 2, failed: 0 });
  });

  it("skips users with a very recent successful evaluation — never double-counted as enqueued", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await schedulePeriodicUserEvaluation({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveEligibleUsers: async () => ({
        userIds: ["user-1", "user-2", "user-3"],
        nextCursor: "user-3",
      }),
      resolveRecentlySucceeded: async () => new Set(["user-2"]),
      resolveSymbols: async () => ({ ok: true, symbols: [] }),
    });
    expect(result).toEqual({ eligibleUsers: 3, skippedRecent: 1, enqueued: 2, failed: 0 });
  });

  it("no eligible users — returns all-zero without calling recency/symbol resolution at all", async () => {
    const resolveRecentlySucceeded = vi.fn();
    const resolveSymbols = vi.fn();
    const result = await schedulePeriodicUserEvaluation({
      evaluatedAt: ORCH_FIXTURE_NOW,
      resolveEligibleUsers: async () => ({ userIds: [], nextCursor: null }),
      resolveRecentlySucceeded,
      resolveSymbols,
    });
    expect(result).toEqual({ eligibleUsers: 0, skippedRecent: 0, enqueued: 0, failed: 0 });
    expect(resolveRecentlySucceeded).not.toHaveBeenCalled();
    expect(resolveSymbols).not.toHaveBeenCalled();
  });

  it("a user-not-found/invalid symbol resolution is skipped honestly, never counted as a failure", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await schedulePeriodicUserEvaluation({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveEligibleUsers: async () => ({ userIds: ["deleted-user"], nextCursor: "deleted-user" }),
      resolveRecentlySucceeded: async () => new Set(),
      resolveSymbols: async () => ({ ok: false }),
    });
    expect(result).toEqual({ eligibleUsers: 1, skippedRecent: 0, enqueued: 0, failed: 0 });
  });

  it("one user's resolution failure never blocks the rest of the batch", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await schedulePeriodicUserEvaluation({
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveEligibleUsers: async () => ({
        userIds: ["user-1", "user-2"],
        nextCursor: "user-2",
      }),
      resolveRecentlySucceeded: async () => new Set(),
      resolveSymbols: async (userId: string) => {
        if (userId === "user-1") throw new Error("directory outage for this one user");
        return { ok: true, symbols: [] };
      },
    });
    expect(result).toEqual({ eligibleUsers: 2, skippedRecent: 0, enqueued: 1, failed: 1 });
  });

  it("repeated calls in the same 10-minute bucket collapse via idempotency — never a duplicate job for the same user", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const params = {
      evaluatedAt: ORCH_FIXTURE_NOW,
      repository,
      resolveEligibleUsers: async () => ({ userIds: ["user-1"], nextCursor: "user-1" }),
      resolveRecentlySucceeded: async () => new Set<string>(),
      resolveSymbols: async () => ({ ok: true, symbols: ["AAPL"] }),
    };
    const first = await schedulePeriodicUserEvaluation(params);
    const second = await schedulePeriodicUserEvaluation(params);
    expect(first.enqueued).toBe(1);
    expect(second.enqueued).toBe(0); // same idempotency key — upsert with ignoreDuplicates
  });

  it("a repository failure degrades to an honest zero-enqueued result rather than throwing", async () => {
    const result = await schedulePeriodicUserEvaluation({
      evaluatedAt: ORCH_FIXTURE_NOW,
      resolveEligibleUsers: async () => ({ userIds: ["user-1"], nextCursor: "user-1" }),
      resolveRecentlySucceeded: async () => new Set(),
      resolveSymbols: async () => ({ ok: true, symbols: [] }),
      // No `repository` injected — falls through to the mocked
      // `getOrchestrationRepository`, which throws in this test file's setup.
    });
    expect(result.enqueued).toBe(0);
    expect(result.eligibleUsers).toBe(1);
  });
});
