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
import type { RunRadarEngineParams } from "@/features/radar-engine/service";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { buildRadarFusedSituation } from "@/features/radar-engine/test-fixtures";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { TrustedUserAccess } from "@/features/personal-intelligence/types";
import { buildDiscoveryCandidate } from "@/features/discovery-bridge/test-fixtures";
import { MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES } from "@/features/discovery-bridge/eligibility";
import type { GlobalCandidateState } from "@/features/market-scanner/types";
import { buildHolding } from "@/lib/mock-portfolio-data";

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
  radarReceivedPersonalProfile: () => RunRadarEngineParams["personalProfile"] | undefined;
};

function makeHarness(overrides: Partial<UserPipelineDependencies> = {}): Harness {
  const signalRepo = createInMemorySignalRepository();
  const radarRepo = createInMemoryRadarRepository();
  const calls: string[] = [];
  let receivedSignals: WavjorSignal[] | null = null;
  let receivedPersonalProfile: RunRadarEngineParams["personalProfile"] | undefined;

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
      receivedPersonalProfile = params.personalProfile;
      return runRadarEngine({ ...params, repository: radarRepo });
    },
    ...overrides,
  };

  return {
    deps,
    signalRepo,
    radarRepo,
    calls,
    radarReceivedSignals: () => receivedSignals,
    radarReceivedPersonalProfile: () => receivedPersonalProfile,
  };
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
    runGlobalMarketScan: async () => ({ ok: true, counts: {} }),
    runOutcomeEvaluation: async () => ({ ok: true, counts: {} }),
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

describe("user pipeline — real risk profile / investment horizon loading (Final Production Wiring Phase)", () => {
  it("1. a valid loaded profile reaches the real runRadarEngine call", async () => {
    const harness = makeHarness({
      loadPersonalProfile: async () => ({ riskProfile: "AGGRESSIVE", investmentHorizon: "SWING" }),
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(harness.radarReceivedPersonalProfile()).toEqual({
      riskProfile: "AGGRESSIVE",
      investmentHorizon: "SWING",
    });
  });

  it("2. no loadPersonalProfile dependency injected — defaults safely, never crashes", async () => {
    const harness = makeHarness(); // no loadPersonalProfile override
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(harness.radarReceivedPersonalProfile()).toEqual({
      riskProfile: "BALANCED",
      investmentHorizon: "MEDIUM_TERM",
    });
  });

  it("3. loadPersonalProfile throwing (e.g. migration not yet applied) defaults safely and the pipeline still succeeds", async () => {
    const harness = makeHarness({
      loadPersonalProfile: async () => {
        throw new Error("column risk_profile does not exist");
      },
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(harness.radarReceivedPersonalProfile()).toEqual({
      riskProfile: "BALANCED",
      investmentHorizon: "MEDIUM_TERM",
    });
  });

  it("4. a CONSERVATIVE risk profile genuinely changes the persisted Radar risk-alignment assessment for a real situation", async () => {
    // BTC is on the known-crypto symbol heuristic (asset-risk.ts) — a HIGH
    // risk tier from the symbol alone, so this case doesn't depend on
    // `assetType` flowing through `buildHoldingsWeights` at all (see test
    // #5 below, which uses an equity holding and DOES depend on it).
    const btcSituation = buildRadarFusedSituation({
      id: "fus:asset_move:asset:BTC:movement:5D",
      subjectKey: "asset:BTC:movement:5D",
      primaryEntity: "BTC",
      affectedAssets: ["BTC"],
      direction: "POSITIVE",
    });
    const btcContext: WavjorIntelligenceContext = {
      stories: [],
      signals: [],
      generatedAt: NOW,
      brain: null,
      fusedSituations: [btcSituation],
      fusionMeta: {
        hasVerifiedLiveEventEvidence: false,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
    };
    const holdingUserContext: LoadBackgroundUserContextResult = {
      ok: true,
      context: {
        userId: USER,
        personalInput: {
          holdings: [
            buildHolding({
              symbol: "BTC",
              name: "Bitcoin",
              shares: 1,
              avgPrice: 30_000,
              currentPrice: 60_000,
              currency: "USD",
              assetType: "crypto",
            }),
          ],
          cashBalance: 0,
          exchangeRates: {},
          watchlistSymbols: [],
        },
        activeAlertRules: [],
        trustedAccess: { userId: USER, client: {} as TrustedUserAccess["client"] },
      },
    };
    const conservative = makeHarness({
      loadUserContext: async (userId) =>
        userId === USER ? holdingUserContext : okUserContext("nope"),
      buildContext: async () => btcContext,
      loadPersonalProfile: async () => ({
        riskProfile: "CONSERVATIVE",
        investmentHorizon: "MEDIUM_TERM",
      }),
    });
    const aggressive = makeHarness({
      loadUserContext: async (userId) =>
        userId === USER ? holdingUserContext : okUserContext("nope"),
      buildContext: async () => btcContext,
      loadPersonalProfile: async () => ({
        riskProfile: "AGGRESSIVE",
        investmentHorizon: "MEDIUM_TERM",
      }),
    });

    await execute(buildChangeDrivenJob(), conservative);
    await execute(buildChangeDrivenJob(), aggressive);

    const conservativeBtc = (await conservative.radarRepo.listSituations(USER)).find(
      (s) => s.primarySymbol === "BTC",
    );
    const aggressiveBtc = (await aggressive.radarRepo.listSituations(USER)).find(
      (s) => s.primarySymbol === "BTC",
    );
    // Same underlying situation, same holding — only the stated risk
    // profile differs, and that alone is enough to flip risk alignment
    // (personalization changes relevance/alignment, never the situation's
    // own truth fields, which stay identical below).
    expect(conservativeBtc?.personalRelevance?.riskAlignment).toBe(
      "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
    );
    expect(aggressiveBtc?.personalRelevance?.riskAlignment).toBe("ALIGNED");
    expect(conservativeBtc?.direction).toBe(aggressiveBtc?.direction);
    expect(conservativeBtc?.relevance.tier).toBe(aggressiveBtc?.relevance.tier);
  });

  it("5. Production Semantic + Risk-Fit Cleanup V1 — an owned EQUITY holding (no symbol-based tier heuristic) gets a real risk-alignment result, never the blanket UNKNOWN — root cause was buildHoldingsWeights() silently dropping assetType", async () => {
    const aaplSituation = buildRadarFusedSituation({
      id: "fus:asset_move:asset:AAPL:movement:5D",
      subjectKey: "asset:AAPL:movement:5D",
      primaryEntity: "AAPL",
      affectedAssets: ["AAPL"],
      direction: "POSITIVE",
    });
    const aaplContext: WavjorIntelligenceContext = {
      stories: [],
      signals: [],
      generatedAt: NOW,
      brain: null,
      fusedSituations: [aaplSituation],
      fusionMeta: {
        hasVerifiedLiveEventEvidence: false,
        hasSimulatedEventEvidence: false,
        hasMacroEvidence: false,
      },
    };
    const holdingUserContext: LoadBackgroundUserContextResult = {
      ok: true,
      context: {
        userId: USER,
        personalInput: {
          holdings: [
            buildHolding({
              symbol: "AAPL",
              name: "Apple Inc.",
              shares: 50,
              avgPrice: 150,
              currentPrice: 200,
              currency: "USD",
              assetType: "equity",
            }),
          ],
          cashBalance: 0,
          exchangeRates: {},
          watchlistSymbols: [],
        },
        activeAlertRules: [],
        trustedAccess: { userId: USER, client: {} as TrustedUserAccess["client"] },
      },
    };
    const harness = makeHarness({
      loadUserContext: async (userId) =>
        userId === USER ? holdingUserContext : okUserContext("nope"),
      buildContext: async () => aaplContext,
      loadPersonalProfile: async () => ({
        riskProfile: "AGGRESSIVE",
        investmentHorizon: "MEDIUM_TERM",
      }),
    });

    await execute(buildChangeDrivenJob(), harness);

    const aapl = (await harness.radarRepo.listSituations(USER)).find(
      (s) => s.primarySymbol === "AAPL",
    );
    expect(aapl?.personalRelevance?.riskAlignment).not.toBe("UNKNOWN");
    expect(aapl?.personalRelevance?.riskAlignment).toBe("ALIGNED");
  });
});

describe("user pipeline — Global Scanner discovery bridge (Final Production Wiring Phase)", () => {
  function unknownDiscoveryCandidate(overrides: Partial<GlobalCandidateState> = {}) {
    return buildDiscoveryCandidate({
      symbol: "NVDA",
      cheapPulse: {
        ...buildDiscoveryCandidate().cheapPulse,
        symbol: "NVDA",
        changePercent: 9,
        observedAt: NOW,
      },
      ...overrides,
    });
  }

  it("1. reads the injected discoveryCandidates and passes them into the REAL runRadarEngine — no bridge reimplementation here", async () => {
    const harness = makeHarness({ discoveryCandidates: [unknownDiscoveryCandidate()] });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    expect(situations.some((s) => s.primarySymbol === "NVDA")).toBe(true);
  });

  it("2. an unknown, never-held/watchlisted symbol (NVDA) reaches a real BROADER_OPPORTUNITY situation through the production path", async () => {
    const harness = makeHarness({ discoveryCandidates: [unknownDiscoveryCandidate()] });
    await execute(buildChangeDrivenJob(), harness);
    const situations = await harness.radarRepo.listSituations(USER);
    const nvda = situations.find((s) => s.primarySymbol === "NVDA");
    expect(nvda?.relevance.tier).toBe("OPPORTUNITY");
    expect(nvda?.personalRelevance?.relevanceClass).toBe("BROADER_OPPORTUNITY");
    expect(nvda?.personalRelevance?.isHeld).toBe(false);
  });

  it("3. a held symbol that ALSO appears as a global discovery merges into ONE situation and stays DIRECTLY_AFFECTS_YOU (no duplicate global/personal Radar)", async () => {
    // The user's own portfolio holds AAPL — the SAME symbol buildTestContext's
    // fixture already produces a real portfolio-driven ASSET_MOVE(POSITIVE)
    // FusedSituation for (signal-engine/test-fixtures.ts's buildSituation).
    const holdingUserContext: LoadBackgroundUserContextResult = {
      ok: true,
      context: {
        userId: USER,
        personalInput: {
          holdings: [
            buildHolding({
              symbol: "AAPL",
              name: "Apple Inc.",
              shares: 50,
              avgPrice: 150,
              currentPrice: 200,
              currency: "USD",
              assetType: "equity",
            }),
          ],
          cashBalance: 0,
          exchangeRates: {},
          watchlistSymbols: [],
        },
        activeAlertRules: [],
        trustedAccess: { userId: USER, client: {} as TrustedUserAccess["client"] },
      },
    };
    const aaplDiscovery = buildDiscoveryCandidate({
      symbol: "AAPL",
      cheapPulse: {
        ...buildDiscoveryCandidate().cheapPulse,
        symbol: "AAPL",
        changePercent: 7,
        observedAt: NOW,
      },
    });
    const harness = makeHarness({
      loadUserContext: async (userId) =>
        userId === USER ? holdingUserContext : okUserContext("nope"),
      discoveryCandidates: [aaplDiscovery],
    });

    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    const aaplSituations = situations.filter((s) => s.primarySymbol === "AAPL");
    expect(aaplSituations).toHaveLength(1); // dedup — never two
    expect(aaplSituations[0].relevance.tier).toBe("OWNED");
    expect(aaplSituations[0].personalRelevance?.relevanceClass).toBe("DIRECTLY_AFFECTS_YOU");
  });

  it("4. the per-user bound is preserved through the real production path — more than the global cap qualifies, only the bounded set materializes for an unrelated user", async () => {
    const manyCandidates: GlobalCandidateState[] = Array.from(
      { length: MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES + 5 },
      (_, index) =>
        buildDiscoveryCandidate({
          symbol: `SYM${index}`,
          candidateId: `global:us-stock:SYM${index}`,
          cheapPulse: {
            ...buildDiscoveryCandidate().cheapPulse,
            symbol: `SYM${index}`,
            // Distinct, decreasing magnitude so the top-N selection is deterministic.
            changePercent: 20 - index,
            observedAt: NOW,
          },
        }),
    );
    const harness = makeHarness({ discoveryCandidates: manyCandidates });
    await execute(buildChangeDrivenJob(), harness);
    const situations = await harness.radarRepo.listSituations(USER);
    const discoveryOrigin = situations.filter((s) => s.primarySymbol?.startsWith("SYM"));
    expect(discoveryOrigin).toHaveLength(MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES);
  });

  it("5. regression — omitting discoveryCandidates entirely behaves exactly as before (zero discovery situations, no crash)", async () => {
    const harness = makeHarness(); // no discoveryCandidates override — undefined
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    expect(
      situations.some((s) => s.personalRelevance?.relevanceClass === "BROADER_OPPORTUNITY"),
    ).toBe(false);
  });

  it("6. an explicitly empty discoveryCandidates array is equally a safe no-op", async () => {
    const harness = makeHarness({ discoveryCandidates: [] });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
  });
});

describe("user pipeline — per-user discovery rollout gate (Final Production Wiring Phase)", () => {
  function unknownDiscoveryCandidate() {
    return buildDiscoveryCandidate({
      symbol: "NVDA",
      cheapPulse: {
        ...buildDiscoveryCandidate().cheapPulse,
        symbol: "NVDA",
        changePercent: 9,
        observedAt: NOW,
      },
    });
  }

  it("1. enabled for this user — discovery candidates flow through unchanged", async () => {
    const harness = makeHarness({
      discoveryCandidates: [unknownDiscoveryCandidate()],
      isDiscoveryEnabledForUser: async () => true,
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    expect(situations.some((s) => s.primarySymbol === "NVDA")).toBe(true);
  });

  it("2. NOT enabled for this user — discovery is withheld, but this user's own Radar evaluation still succeeds", async () => {
    const harness = makeHarness({
      discoveryCandidates: [unknownDiscoveryCandidate()],
      isDiscoveryEnabledForUser: async () => false,
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    expect(situations.some((s) => s.primarySymbol === "NVDA")).toBe(false);
    // The user's own AAPL portfolio-driven situation (from buildTestContext) still persisted.
    expect(situations.length).toBeGreaterThan(0);
  });

  it("3. the flag check throwing withholds discovery safely rather than crashing or leaking fan-out", async () => {
    const harness = makeHarness({
      discoveryCandidates: [unknownDiscoveryCandidate()],
      isDiscoveryEnabledForUser: async () => {
        throw new Error("feature_flags table unavailable");
      },
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    expect(situations.some((s) => s.primarySymbol === "NVDA")).toBe(false);
  });

  it("4. no gate injected at all — discovery flows through unchanged (no gating requested, matches historical default)", async () => {
    const harness = makeHarness({ discoveryCandidates: [unknownDiscoveryCandidate()] });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const situations = await harness.radarRepo.listSituations(USER);
    expect(situations.some((s) => s.primarySymbol === "NVDA")).toBe(true);
  });
});

describe("user pipeline — Position Protection & Decision Tracking V1 integration (Phase 35/36)", () => {
  it("without injected deps, decision tracking is skipped entirely — zero behavior change", async () => {
    const harness = makeHarness();
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const persist = run?.stageResults.find((entry) => entry.stage === "PERSIST_RESULTS");
    expect(persist?.counts.decisionSnapshotsEvaluated).toBeUndefined();
  });

  it("with both deps injected, decision tracking runs after Radar and its counts land on PERSIST_RESULTS", async () => {
    let contextLoadedFor: string | null = null;
    let trackingCalledWithSymbolCount: number | null = null;
    const harness = makeHarness({
      loadHumanActionContext: async (userId) => {
        contextLoadedFor = userId;
        return {
          decisionProfile: null,
          positionsBySymbol: new Map(),
          hasDeployableCapital: true,
          deployableCapitalContext: null,
        };
      },
      runDecisionTracking: async (params) => {
        trackingCalledWithSymbolCount = params.records.length;
        return {
          evaluatedSymbols: ["AAPL"],
          snapshots: [],
          materialTransitions: [],
          previousSnapshots: new Map(),
          persisted: true,
          warnings: [],
        };
      },
    });

    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(contextLoadedFor).toBe(USER);
    expect(trackingCalledWithSymbolCount).not.toBeNull();
    const persist = run?.stageResults.find((entry) => entry.stage === "PERSIST_RESULTS");
    expect(persist?.counts.decisionSnapshotsEvaluated).toBe(1);
    expect(persist?.counts.decisionTrackingPersisted).toBe(1);
  });

  it("a decision-tracking failure is best-effort — never fails the already-successful pipeline run", async () => {
    const harness = makeHarness({
      loadHumanActionContext: async () => {
        throw new Error("profile table unavailable");
      },
      runDecisionTracking: async () => {
        throw new Error("must not be reached");
      },
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(await harness.radarRepo.listSituations(USER)).not.toHaveLength(0);
  });
});

function buildShadowResult(
  overrides: Partial<{ processed: number; materialTransitions: number; failures: number }> = {},
) {
  return {
    attempted: overrides.processed ?? 0,
    produced: overrides.processed ?? 0,
    adapterFailures: 0,
    persistenceFailures: 0,
    failures: overrides.failures ?? 0,
    processed: overrides.processed ?? 0,
    materialTransitions: overrides.materialTransitions ?? 0,
    nonMaterialEvaluations: 0,
    staleWriteRejections: 0,
    equivalenceMatches: 0,
    equivalenceMismatches: 0,
    intentionallyExcludedLifecycleCount: 0,
    reasonCodeCounts: {},
  };
}

describe("user pipeline — Master Brain shadow SetupState generation (Phase 2 §2.14/§2.15, activated Phase 3)", () => {
  it("without an injected runShadowSetupStateGeneration, shadow generation is skipped entirely — zero behavior change", async () => {
    const harness = makeHarness();
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
  });

  it("with runShadowSetupStateGeneration injected, it receives THIS run's own Signal records and evaluatedAt", async () => {
    let receivedSignalCount: number | null = null;
    let receivedEvaluatedAt: string | null = null;
    const harness = makeHarness({
      runShadowSetupStateGeneration: async (params) => {
        receivedSignalCount = params.signals.length;
        receivedEvaluatedAt = params.evaluatedAt;
        return buildShadowResult({ processed: params.signals.length });
      },
    });

    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(receivedSignalCount).not.toBeNull();
    expect(receivedEvaluatedAt).toBe(NOW);
  });

  it("a shadow-generation failure is best-effort — never fails the already-successful live pipeline run, and Signal/Radar persist normally", async () => {
    const harness = makeHarness({
      runShadowSetupStateGeneration: async () => {
        throw new Error("shadow repository unavailable");
      },
    });

    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(await harness.radarRepo.listSituations(USER)).not.toHaveLength(0);
  });

  it("shadow generation runs AFTER Signal persists but does not block or alter Radar's own result", async () => {
    const callOrder: string[] = [];
    const harness = makeHarness({
      runShadowSetupStateGeneration: async () => {
        callOrder.push("shadow");
        return buildShadowResult();
      },
    });
    // Radar's own repository write is observable after `execute()` resolves;
    // this test only needs to prove the run still succeeds and Radar still
    // persisted — the ordering guarantee itself is enforced by this file's
    // source position (before the Radar call) in `user-pipeline.ts`, not
    // re-derived here via a race.
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(callOrder).toEqual(["shadow"]);
    expect(await harness.radarRepo.listSituations(USER)).not.toHaveLength(0);
  });
});

describe("user pipeline — Smart Alerts V2 integration (Phase 36/37/38)", () => {
  it("without an injected runSmartAlerts, Smart Alerts is skipped entirely — zero behavior change", async () => {
    const harness = makeHarness({
      loadHumanActionContext: async () => ({
        decisionProfile: null,
        positionsBySymbol: new Map(),
        hasDeployableCapital: true,
        deployableCapitalContext: null,
      }),
      runDecisionTracking: async () => ({
        evaluatedSymbols: ["AAPL"],
        snapshots: [],
        materialTransitions: [],
        previousSnapshots: new Map(),
        persisted: true,
        warnings: [],
      }),
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const persist = run?.stageResults.find((entry) => entry.stage === "PERSIST_RESULTS");
    expect(persist?.counts.smartAlertEvaluated).toBeUndefined();
  });

  it("with runSmartAlerts injected, it runs after decision tracking using that SAME run's transitions/snapshots, and its counts land on PERSIST_RESULTS", async () => {
    let receivedTransitionCount: number | null = null;
    let receivedDecisionReady: boolean | null = null;
    const harness = makeHarness({
      loadHumanActionContext: async () => ({
        decisionProfile: {
          effectiveRiskProfile: "BALANCED",
          horizon: "SWING",
          activityStyle: null,
          lossTolerance: null,
          profitProtectionStyle: null,
          concentrationTolerance: null,
          capitalContext: { investableCapitalRange: null, monthlyContributionRange: null },
          deployableCapitalContext: {
            status: "UNKNOWN",
            totalCash: null,
            reservedCash: null,
            deployableCapital: null,
            source: "UNKNOWN",
            sourceConfidence: "LOW",
            updatedAt: null,
            currency: "USD",
            freshness: "FRESH",
            reasonCodes: ["no-capital-data"],
            version: 1,
          },
          liquidityConstraint: null,
          assetPreferences: { preferred: [], excluded: [] },
          profileConfidence: "HIGH",
          decisionReady: true,
        },
        positionsBySymbol: new Map(),
        hasDeployableCapital: true,
        deployableCapitalContext: null,
      }),
      runDecisionTracking: async () => ({
        evaluatedSymbols: ["AAPL"],
        snapshots: [],
        materialTransitions: [{ eventId: "u:AAPL:t:2" } as never],
        previousSnapshots: new Map(),
        persisted: true,
        warnings: [],
      }),
      runSmartAlerts: async (params) => {
        receivedTransitionCount = params.transitions.length;
        receivedDecisionReady = params.decisionReady;
        return {
          smartAlertEvaluated: 1,
          smartAlertCreated: 1,
          smartAlertSuppressed: 0,
          bySeverity: { LOW: 0, MEDIUM: 0, HIGH: 1, CRITICAL: 0 },
          byCategory: {
            POSITION_RISK: 1,
            POSITION_RECOVERY: 0,
            NEW_OPPORTUNITY: 0,
            OPPORTUNITY_WEAKENED: 0,
            DECISION_CHANGED: 0,
            THESIS_WARNING: 0,
            PROFILE_OR_PORTFOLIO_RISK: 0,
            SYSTEM_STATUS: 0,
          },
          notificationEligibleCount: 1,
          persisted: true,
          warnings: [],
        };
      },
    });

    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    expect(receivedTransitionCount).toBe(1);
    expect(receivedDecisionReady).toBe(true);
    const persist = run?.stageResults.find((entry) => entry.stage === "PERSIST_RESULTS");
    expect(persist?.counts.smartAlertEvaluated).toBe(1);
    expect(persist?.counts.smartAlertCreated).toBe(1);
    expect(persist?.counts.smartAlertPersisted).toBe(1);
  });

  it("a Smart Alerts failure is best-effort — never fails the already-successful pipeline run, and Decision Tracking's own success is unaffected", async () => {
    const harness = makeHarness({
      loadHumanActionContext: async () => ({
        decisionProfile: null,
        positionsBySymbol: new Map(),
        hasDeployableCapital: true,
        deployableCapitalContext: null,
      }),
      runDecisionTracking: async () => ({
        evaluatedSymbols: ["AAPL"],
        snapshots: [],
        materialTransitions: [],
        previousSnapshots: new Map(),
        persisted: true,
        warnings: [],
      }),
      runSmartAlerts: async () => {
        throw new Error("notifications table unavailable");
      },
    });
    const { run } = await execute(buildChangeDrivenJob(), harness);
    expect(run?.status).toBe("SUCCEEDED");
    const persist = run?.stageResults.find((entry) => entry.stage === "PERSIST_RESULTS");
    expect(persist?.counts.decisionTrackingPersisted).toBe(1); // decision tracking's own counts still landed
    expect(await harness.radarRepo.listSituations(USER)).not.toHaveLength(0);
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
        runGlobalMarketScan: async () => ({ ok: true, counts: {} }),
        runOutcomeEvaluation: async () => ({ ok: true, counts: {} }),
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
