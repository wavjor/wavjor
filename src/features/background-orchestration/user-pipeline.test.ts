import { describe, expect, it, vi } from "vitest";

/**
 * Background User Pipeline Wiring tests. The signal/radar persistence
 * modules are mocked (same discipline as their own service tests) so no
 * real Supabase client is ever constructed — every engine run gets an
 * explicit in-memory repository. The orchestration persistence module and
 * market-data are mocked for the `service.ts` bootstrap-scheduling tests.
 */
vi.mock("@/features/signal-engine/persistence", () => ({
  getSignalRepository: vi.fn(async () => {
    throw new Error("real signal persistence must not be reached from tests");
  }),
}));
vi.mock("@/features/radar-engine/persistence", () => ({
  getRadarRepository: vi.fn(async () => {
    throw new Error("real radar persistence must not be reached from tests");
  }),
}));
vi.mock("@/features/background-orchestration/persistence", () => ({
  getOrchestrationRepository: vi.fn(async () => {
    throw new Error("real orchestration persistence must not be reached from tests");
  }),
  getAffinityProvider: vi.fn(async () => {
    throw new Error("real affinity must not be reached from tests");
  }),
  getBackgroundUserPipeline: vi.fn(async () => {
    throw new Error("real user pipeline wiring must not be reached from tests");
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
}));

import { createUserPipelineExecutor } from "@/features/background-orchestration/user-pipeline";
import type { UserPipelineDependencies } from "@/features/background-orchestration/user-pipeline";
import {
  executeOrchestrationJob,
  type OrchestrationStageExecutors,
} from "@/features/background-orchestration/runner";
import { createInMemoryOrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import { buildIdempotencyKey } from "@/features/background-orchestration/idempotency";
import { buildUserBootstrapJob } from "@/features/background-orchestration/scheduler-policy";
import { scheduleUserBootstrapEvaluation } from "@/features/background-orchestration/service";
import { buildEntry, buildSharedJob } from "@/features/background-orchestration/test-fixtures";
import type {
  CheapWatchOutcome,
  OrchestrationJob,
} from "@/features/background-orchestration/types";
import type { LoadBackgroundUserContextResult } from "@/features/background-orchestration/user-context";
import { runSignalEngine } from "@/features/signal-engine/service";
import { createInMemorySignalRepository } from "@/features/signal-engine/in-memory-repository";
import type { SignalRepository } from "@/features/signal-engine/in-memory-repository";
import { buildEngineInput } from "@/features/signal-engine/test-fixtures";
import type { WavjorSignal } from "@/features/signal-engine/types";
import { runRadarEngine } from "@/features/radar-engine/service";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { TrustedUserAccess } from "@/features/personal-intelligence/types";

const NOW = "2026-08-10T12:00:00.000Z";
const USER = "11111111-1111-4111-8111-111111111111";

function buildTestContext(): WavjorIntelligenceContext {
  const input = buildEngineInput({ evaluatedAt: NOW });
  return {
    stories: [],
    signals: [],
    generatedAt: NOW,
    brain: null,
    fusedSituations: input.situations.map((situation) => ({
      ...situation,
      observedAt: NOW,
      effectiveAt: NOW,
    })),
    fusionMeta: input.fusionMeta,
  };
}

function okUserContext(userId: string): LoadBackgroundUserContextResult {
  return {
    ok: true,
    context: {
      userId,
      personalInput: {
        holdings: [],
        cashBalance: 0,
        exchangeRates: {},
        watchlistSymbols: ["AAPL"],
      },
      activeAlertRules: [],
      trustedAccess: { userId, client: {} as TrustedUserAccess["client"] },
    },
  };
}

type Harness = {
  deps: UserPipelineDependencies;
  signalRepo: SignalRepository;
  radarRepo: RadarRepository;
  calls: string[];
  radarReceivedSignals: () => WavjorSignal[] | null;
};

function makeHarness(overrides: Partial<UserPipelineDependencies> = {}): Harness {
  const signalRepo = createInMemorySignalRepository();
  const radarRepo = createInMemoryRadarRepository();
  const calls: string[] = [];
  let receivedSignals: WavjorSignal[] | null = null;

  const deps: UserPipelineDependencies = {
    now: NOW,
    loadUserContext: async (userId) =>
      userId === USER
        ? okUserContext(userId)
        : {
            ok: false,
            failure: {
              classification: "NON_RETRYABLE",
              reasonCode: "invalid-input:user-not-found",
            },
          },
    buildContext: async () => buildTestContext(),
    runSignal: async (params) => {
      calls.push("signal");
      return runSignalEngine({ ...params, repository: signalRepo });
    },
    runRadar: async (params) => {
      calls.push("radar");
      receivedSignals = params.wavjorSignals;
      return runRadarEngine({ ...params, repository: radarRepo });
    },
    ...overrides,
  };

  return { deps, signalRepo, radarRepo, calls, radarReceivedSignals: () => receivedSignals };
}

function pipelineExecutors(
  pipeline: (params: {
    job: OrchestrationJob;
    outcome: CheapWatchOutcome | null;
  }) => ReturnType<ReturnType<typeof createUserPipelineExecutor>>,
): OrchestrationStageExecutors {
  return {
    acquireContext: async () => ({
      ok: true,
      entries: [buildEntry({ observedAt: NOW })],
      activeState: null,
      providerStageCalled: false,
      reusedUpstreamResult: true,
    }),
    fanOutSharedChange: async () => ({ ok: true, counts: {} }),
    runUserPipeline: pipeline,
  };
}

function buildChangeDrivenJob(overrides: Partial<OrchestrationJob> = {}): OrchestrationJob {
  const jobId = buildIdempotencyKey({
    jobType: "USER_EVALUATION",
    scopeKind: "user",
    userId: USER,
    symbols: ["AAPL"],
    evaluatedAt: NOW,
    changeFingerprint: "fp1",
  });
  if (!jobId) throw new Error("test: bad clock");
  return {
    jobId,
    idempotencyKey: jobId,
    jobType: "USER_EVALUATION",
    scopeKind: "user",
    userId: USER,
    symbols: ["AAPL"],
    priority: 60,
    reasonCodes: ["fanout:shared-change=chg:test"],
    sharedChangeKey: "chg:test",
    triggerReason: "CHANGE_DRIVEN",
    dueAt: NOW,
    status: "PENDING",
    attemptCount: 0,
    leaseOwner: null,
    leaseExpiresAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function buildBootstrapJob(): OrchestrationJob {
  const job = buildUserBootstrapJob({ userId: USER, symbols: ["AAPL"], evaluatedAt: NOW });
  if (!job) throw new Error("test: failed to build bootstrap job");
  return job;
}

async function execute(job: OrchestrationJob, harness: Harness, now = NOW) {
  const repository = createInMemoryOrchestrationRepository();
  await repository.enqueueJob(job);
  const result = await executeOrchestrationJob({
    jobId: job.jobId,
    repository,
    executors: pipelineExecutors(createUserPipelineExecutor(harness.deps)),
    workerId: "w1",
    now,
  });
  return { ...result, repository };
}

function stageStatuses(run: { stageResults: { stage: string; status: string }[] } | null) {
  return run?.stageResults.map((entry) => `${entry.stage}:${entry.status}`) ?? [];
}

describe("user pipeline — change-driven execution", () => {
  it("executes the real pipeline end-to-end and persists Signal + Radar state", async () => {
    const harness = makeHarness();
    const { run, repository } = await execute(buildChangeDrivenJob(), harness);

    expect(run?.status).toBe("SUCCEEDED");
    expect(stageStatuses(run)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:SKIPPED",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:RAN",
      "RADAR_EVALUATION:RAN",
      "PERSIST_RESULTS:RAN",
    ]);
    expect(await harness.signalRepo.listSignalStates(USER)).not.toHaveLength(0);
    expect(await harness.radarRepo.listSituations(USER)).not.toHaveLength(0);
    const persist = run?.stageResults.find((entry) => entry.stage === "PERSIST_RESULTS");
    expect(persist?.counts.signalStatesPersisted).toBeGreaterThan(0);
    expect(persist?.counts.radarSituationsPersisted).toBeGreaterThan(0);
    expect((await repository.getJob(run!.jobId))?.status).toBe("SUCCEEDED");
  });

  it("reuses the settled shared change instead of re-gating on a per-user cheap watch", async () => {
    const harness = makeHarness();
    const { run } = await execute(buildChangeDrivenJob(), harness);
    const cheapWatch = run?.stageResults.find((entry) => entry.stage === "CHEAP_WATCH");
    expect(cheapWatch?.status).toBe("SKIPPED");
    expect(cheapWatch?.reasonCode).toBe("skip:shared-change-pre-established");
    expect(cheapWatch?.reusedUpstreamResult).toBe(true);
    // The pipeline reports the reuse on the heavy stages too.
    const fusion = run?.stageResults.find((entry) => entry.stage === "INTELLIGENCE_FUSION");
    expect(fusion?.reusedUpstreamResult).toBe(true);
  });

  it("runs Signal strictly before Radar, and Radar receives THIS run's Signal records", async () => {
    const harness = makeHarness();
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(harness.calls).toEqual(["signal", "radar"]);
    const persisted = await harness.signalRepo.listSignalStates(USER);
    const received = harness.radarReceivedSignals();
    expect(received).not.toBeNull();
    expect(received!.map((signal) => signal.signalId).sort()).toEqual(
      persisted.map((signal) => signal.signalId).sort(),
    );
  });

  it("an identical re-detection cannot re-run the job or duplicate lifecycle history", async () => {
    const harness = makeHarness();
    const job = buildChangeDrivenJob();
    const { repository } = await execute(job, harness);
    const signals = await harness.signalRepo.listSignalStates(USER);
    const historyBefore = await harness.signalRepo.listHistoryEvents(USER, signals[0].signalId);

    // Same logical work re-enqueued: rejected by idempotent identity...
    expect((await repository.enqueueJob(job)).enqueued).toBe(false);
    // ...and the already-succeeded job cannot be claimed again.
    const again = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: pipelineExecutors(createUserPipelineExecutor(harness.deps)),
      workerId: "w2",
      now: "2026-08-10T12:05:00.000Z",
    });
    expect(again.claimed).toBe(false);
    const historyAfter = await harness.signalRepo.listHistoryEvents(USER, signals[0].signalId);
    expect(historyAfter).toHaveLength(historyBefore.length);
  });
});

describe("user pipeline — bootstrap execution", () => {
  it("executes despite no meaningful market movement (gating bypassed, not falsified)", async () => {
    const harness = makeHarness();
    const { run } = await execute(buildBootstrapJob(), harness);

    expect(run?.status).toBe("SUCCEEDED");
    // Cheap watch RAN honestly — first sighting is a BASELINE, and the
    // heavy stages still ran because the trigger is the user's own context.
    expect(stageStatuses(run)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:RAN",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:RAN",
      "RADAR_EVALUATION:RAN",
      "PERSIST_RESULTS:RAN",
    ]);
    const cheapWatch = run?.stageResults.find((entry) => entry.stage === "CHEAP_WATCH");
    expect(cheapWatch?.reasonCode).toBe("cheap-watch:overall=BASELINE");
    expect(await harness.signalRepo.listSignalStates(USER)).not.toHaveLength(0);
    expect(await harness.radarRepo.listSituations(USER)).not.toHaveLength(0);
  });

  it("does not fabricate a shared market change or any fanout/notification eligibility", async () => {
    const job = buildBootstrapJob();
    expect(job.sharedChangeKey).toBeNull();
    expect(job.reasonCodes).toEqual(["schedule:user-bootstrap"]);
    expect(job.reasonCodes.some((code) => code.startsWith("fanout:"))).toBe(false);

    const harness = makeHarness();
    const { run } = await execute(job, harness);
    // No USER_FANOUT stage exists on a user run, and nothing is reported
    // as a reused shared result — there was no shared change.
    expect(run?.stageResults.some((entry) => entry.stage === "USER_FANOUT")).toBe(false);
    const fusion = run?.stageResults.find((entry) => entry.stage === "INTELLIGENCE_FUSION");
    expect(fusion?.reusedUpstreamResult).toBe(false);
  });

  it("without the BOOTSTRAP trigger, the same no-movement user job stays gated (heavy stages skipped)", async () => {
    const harness = makeHarness();
    const gated = buildChangeDrivenJob({ sharedChangeKey: null, triggerReason: undefined });
    const { run } = await execute(gated, harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(stageStatuses(run)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:RAN",
      "INTELLIGENCE_FUSION:SKIPPED",
      "SIGNAL_EVALUATION:SKIPPED",
      "RADAR_EVALUATION:SKIPPED",
      "PERSIST_RESULTS:SKIPPED",
    ]);
    expect(harness.calls).toEqual([]);
    expect(await harness.signalRepo.listSignalStates(USER)).toHaveLength(0);
  });
});

describe("user pipeline — failure semantics", () => {
  it("Signal persistence failure prevents success and maps to bounded retry", async () => {
    const base = makeHarness();
    const failingSignalRepo: SignalRepository = {
      ...createInMemorySignalRepository(),
      saveSignalState: async () => {
        throw new Error("disk full");
      },
    };
    const harness = makeHarness({
      runSignal: async (params) => {
        base.calls.push("signal");
        return runSignalEngine({ ...params, repository: failingSignalRepo });
      },
      runRadar: base.deps.runRadar,
    });

    const { run, repository } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("FAILED");
    expect(run?.failure?.classification).toBe("RETRYABLE");
    expect(run?.failure?.reasonCode).toBe("storage-unavailable:signal-state-write");
    expect(stageStatuses(run)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:SKIPPED",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:FAILED",
      "RADAR_EVALUATION:SKIPPED",
      "PERSIST_RESULTS:SKIPPED",
    ]);
    // Radar never ran after the Signal failure.
    expect(base.calls).toEqual(["signal"]);
    // Transient → retry semantics: job requeued PENDING with a backoff dueAt.
    expect(run?.retryScheduledAt).not.toBeNull();
    const job = await repository.getJob(run!.jobId);
    expect(job?.status).toBe("PENDING");
    expect(job?.attemptCount).toBe(1);
  });

  it("Radar persistence failure prevents success while Signal's completed work is reported accurately", async () => {
    const failingRadarRepo: RadarRepository = {
      ...createInMemoryRadarRepository(),
      saveSituation: async () => {
        throw new Error("disk full");
      },
    };
    const harness = makeHarness();
    harness.deps.runRadar = async (params) => {
      harness.calls.push("radar");
      return runRadarEngine({ ...params, repository: failingRadarRepo });
    };

    const { run, repository } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("FAILED");
    expect(run?.failure?.reasonCode).toBe("storage-unavailable:radar-state-write");
    expect(stageStatuses(run)).toEqual([
      "ACQUIRE_CONTEXT:RAN",
      "CHEAP_WATCH:SKIPPED",
      "INTELLIGENCE_FUSION:RAN",
      "SIGNAL_EVALUATION:RAN",
      "RADAR_EVALUATION:FAILED",
      "PERSIST_RESULTS:SKIPPED",
    ]);
    const signalStage = run?.stageResults.find((entry) => entry.stage === "SIGNAL_EVALUATION");
    expect(signalStage?.counts.signalsEvaluated).toBeGreaterThan(0);
    expect((await repository.getJob(run!.jobId))?.status).toBe("PENDING");
  });

  it("a nonexistent user is terminal — no endless retries", async () => {
    const harness = makeHarness();
    const missingUser = "33333333-3333-4333-8333-333333333333";
    const job = buildChangeDrivenJob({ userId: missingUser });
    const { run, repository } = await execute(job, harness);
    expect(run?.status).toBe("FAILED");
    expect(run?.failure?.classification).toBe("NON_RETRYABLE");
    expect(run?.failure?.reasonCode).toBe("invalid-input:user-not-found");
    expect(run?.retryScheduledAt).toBeNull();
    expect((await repository.getJob(job.jobId))?.status).toBe("FAILED");
    // Terminal: cannot be claimed again.
    const again = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: pipelineExecutors(createUserPipelineExecutor(harness.deps)),
      workerId: "w2",
      now: "2026-08-10T13:00:00.000Z",
    });
    expect(again.claimed).toBe(false);
  });

  it("fails closed on a malformed job (missing userId)", async () => {
    const harness = makeHarness();
    const pipeline = createUserPipelineExecutor(harness.deps);
    const result = await pipeline({
      job: buildChangeDrivenJob({ userId: null as unknown as string }),
      outcome: null,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.failure.classification).toBe("NON_RETRYABLE");
      expect(result.failure.reasonCode).toBe("invalid-input:job-scope");
    }
    expect(harness.calls).toEqual([]);
  });

  it("a temporarily unavailable user context is retryable, never an empty-portfolio evaluation", async () => {
    const harness = makeHarness({
      loadUserContext: async () => ({
        ok: false,
        failure: { classification: "RETRYABLE", reasonCode: "upstream-unavailable:user-context" },
      }),
    });
    const { run, repository } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("FAILED");
    expect(run?.failure?.classification).toBe("RETRYABLE");
    expect((await repository.getJob(run!.jobId))?.status).toBe("PENDING");
    expect(harness.calls).toEqual([]); // no engine ever saw a fabricated context
  });

  it("an Intelligence/Fusion failure is retryable and never reaches Signal/Radar", async () => {
    const harness = makeHarness({
      buildContext: async () => {
        throw new Error("fusion unavailable");
      },
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("FAILED");
    expect(run?.failure?.reasonCode).toBe("upstream-unavailable:intelligence-fusion");
    expect(harness.calls).toEqual([]);
  });
});

describe("user pipeline — mock/stale evidence stays fail-closed", () => {
  it("simulated shared entries classify DATA_UNAVAILABLE and never fan out user work", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    let fanoutCalls = 0;
    const { run } = await executeOrchestrationJob({
      jobId: job.jobId,
      repository,
      executors: {
        acquireContext: async () => ({
          ok: true,
          entries: [buildEntry({ isSimulated: true, observedAt: NOW })],
          activeState: null,
          providerStageCalled: false,
          reusedUpstreamResult: true,
        }),
        fanOutSharedChange: async () => {
          fanoutCalls += 1;
          return { ok: true, counts: {} };
        },
        runUserPipeline: async () => ({ ok: true, stageCounts: {}, reusedUpstreamResult: false }),
      },
      workerId: "w1",
      now: NOW,
    });
    const cheapWatch = run?.stageResults.find((entry) => entry.stage === "CHEAP_WATCH");
    expect(cheapWatch?.reasonCode).toBe("cheap-watch:overall=DATA_UNAVAILABLE");
    const fanout = run?.stageResults.find((entry) => entry.stage === "USER_FANOUT");
    expect(fanout?.status).toBe("SKIPPED");
    expect(fanoutCalls).toBe(0);
  });
});

describe("scheduleUserBootstrapEvaluation", () => {
  const resolveSymbols = async () => ({ ok: true as const, symbols: ["AAPL"] });

  it("schedules a PENDING BOOTSTRAP job and dedupes repeats in the same bucket", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const first = await scheduleUserBootstrapEvaluation({
      userId: USER,
      evaluatedAt: NOW,
      repository,
      resolveSymbols,
    });
    expect(first.scheduled).toBe(true);
    expect(first.reason).toBe("scheduled");

    const job = await repository.getJob(first.jobId!);
    expect(job?.status).toBe("PENDING");
    expect(job?.triggerReason).toBe("BOOTSTRAP");
    expect(job?.sharedChangeKey).toBeNull();

    // A burst of context mutations inside the same evaluation bucket
    // collapses onto the one job — no duplicate lifecycle history spam.
    const duplicate = await scheduleUserBootstrapEvaluation({
      userId: USER,
      evaluatedAt: "2026-08-10T12:30:00.000Z",
      repository,
      resolveSymbols,
    });
    expect(duplicate.scheduled).toBe(false);
    expect(duplicate.reason).toBe("duplicate-idempotency-key");
    expect(duplicate.jobId).toBe(first.jobId);
  });

  it("rejects malformed user ids and reports nonexistent users deterministically", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const malformed = await scheduleUserBootstrapEvaluation({
      userId: "not-a-uuid",
      evaluatedAt: NOW,
      repository,
      resolveSymbols,
    });
    expect(malformed.scheduled).toBe(false);
    expect(malformed.reason).toBe("invalid-user-id");

    const missing = await scheduleUserBootstrapEvaluation({
      userId: USER,
      evaluatedAt: NOW,
      repository,
      resolveSymbols: async () => ({ ok: false as const, reason: "user-not-found" as const }),
    });
    expect(missing.scheduled).toBe(false);
    expect(missing.reason).toBe("user-not-found");
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(0);
  });

  it("a user tracking nothing still gets a valid bootstrap job (empty symbols are valid)", async () => {
    const repository = createInMemoryOrchestrationRepository();
    const result = await scheduleUserBootstrapEvaluation({
      userId: USER,
      evaluatedAt: NOW,
      repository,
      resolveSymbols: async () => ({ ok: true as const, symbols: [] }),
    });
    expect(result.scheduled).toBe(true);
    const job = await repository.getJob(result.jobId!);
    expect(job?.symbols).toEqual([]);
    expect(job?.triggerReason).toBe("BOOTSTRAP");
  });
});
