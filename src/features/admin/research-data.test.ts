import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/features/outcome-evaluation/service", () => ({ getCalibrationReport: vi.fn() }));
vi.mock("@/features/admin/orchestration-diagnostics", () => ({ getOrchestrationDiagnostics: vi.fn() }));

import { createAdminClient } from "@/lib/supabase/admin";
import { getCalibrationReport } from "@/features/outcome-evaluation/service";
import { getOrchestrationDiagnostics } from "@/features/admin/orchestration-diagnostics";
import {
  deriveLearningObservations,
  getDecisionMemoryStats,
  getFailureAnalysis,
  getOutcomeMemoryStats,
  getPerformanceScorecard,
  getPortfolioResearchReport,
  getSymbolReplayTimeline,
} from "@/features/admin/research-data";

function mockClient(tables: {
  decisionSnapshots?: { user_id: string; symbol: string; action: string; observed_at: string }[];
  eventsCount?: number;
  outcomeEvaluations?: unknown[];
  throwOn?: "decision_snapshots" | "outcome_evaluations";
}) {
  return {
    from(table: string) {
      if (table === tables.throwOn) throw new Error("boom");
      if (table === "decision_snapshots") {
        return {
          select: () => ({
            limit: () => Promise.resolve({ data: tables.decisionSnapshots ?? [] }),
          }),
        };
      }
      if (table === "decision_events") {
        return {
          select: (_cols: string, params?: { count?: string }) =>
            Promise.resolve({ count: params?.count ? (tables.eventsCount ?? 0) : null }),
        };
      }
      if (table === "outcome_evaluations") {
        const rows = { data: (tables.outcomeEvaluations ?? []).map((payload) => ({ payload })) };
        return {
          select: () => ({
            // listOutcomeEvaluations(): select -> order -> limit
            order: () => ({ limit: () => Promise.resolve(rows) }),
            // getSymbolReplayTimeline(): select -> eq -> order -> limit
            eq: () => ({ order: () => ({ limit: () => Promise.resolve(rows) }) }),
          }),
        };
      }
      throw new Error(`unexpected table: ${table}`);
    }, // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("getDecisionMemoryStats", () => {
  it("aggregates snapshots into distinct users/symbols, action distribution, and date range", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        decisionSnapshots: [
          { user_id: "u1", symbol: "AAPL", action: "HOLD", observed_at: "2026-08-10T00:00:00.000Z" },
          { user_id: "u1", symbol: "TSLA", action: "CONSIDER_SELLING", observed_at: "2026-08-12T00:00:00.000Z" },
          { user_id: "u2", symbol: "AAPL", action: "HOLD", observed_at: "2026-08-14T00:00:00.000Z" },
        ],
        eventsCount: 5,
      }),
    );

    const result = await getDecisionMemoryStats();

    expect(result.totalSnapshots).toBe(3);
    expect(result.totalEvents).toBe(5);
    expect(result.distinctUsers).toBe(2);
    expect(result.distinctSymbols).toBe(2);
    expect(result.oldestObservedAt).toBe("2026-08-10T00:00:00.000Z");
    expect(result.newestObservedAt).toBe("2026-08-14T00:00:00.000Z");
    expect(result.actionDistribution).toEqual({ HOLD: 2, CONSIDER_SELLING: 1 });
  });

  it("degrades to the honest empty shape on a query failure", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ throwOn: "decision_snapshots" }));

    const result = await getDecisionMemoryStats();

    expect(result.totalSnapshots).toBe(0);
    expect(result.actionDistribution).toEqual({});
  });
});

describe("getOutcomeMemoryStats", () => {
  it("counts by status and tracks the date range", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        outcomeEvaluations: [
          { status: "RESOLVED", evaluatedAt: "2026-08-10T00:00:00.000Z" },
          { status: "PENDING", evaluatedAt: "2026-08-14T00:00:00.000Z" },
          { status: "INSUFFICIENT_DATA", evaluatedAt: "2026-08-12T00:00:00.000Z" },
        ],
      }),
    );

    const result = await getOutcomeMemoryStats();

    expect(result).toEqual({
      totalEvaluations: 3,
      pending: 1,
      resolved: 1,
      insufficientData: 1,
      oldestEvaluatedAt: "2026-08-10T00:00:00.000Z",
      newestEvaluatedAt: "2026-08-14T00:00:00.000Z",
    });
  });

  it("degrades to the honest empty shape on a query failure", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ throwOn: "outcome_evaluations" }));

    const result = await getOutcomeMemoryStats();

    expect(result.totalEvaluations).toBe(0);
  });
});

describe("getSymbolReplayTimeline", () => {
  it("returns the evaluation payloads for the requested symbol", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({ outcomeEvaluations: [{ symbol: "AAPL", status: "RESOLVED" }] }),
    );

    const result = await getSymbolReplayTimeline("aapl");

    expect(result).toEqual([{ symbol: "AAPL", status: "RESOLVED" }]);
  });
});

describe("getFailureAnalysis", () => {
  it("ranks INCORRECT resolved evaluations by magnitude and groups by cause/quality", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        outcomeEvaluations: [
          {
            radarSituationId: "r1",
            symbol: "AAPL",
            status: "RESOLVED",
            directionOutcome: "INCORRECT",
            realizedReturnPercent: -2,
            expectedDirection: "UP",
            horizon: "SWING",
            setupQualityBand: "HIGH_QUALITY",
            causeClassification: "EARNINGS",
            evaluatedAt: "2026-08-10T00:00:00.000Z",
          },
          {
            radarSituationId: "r2",
            symbol: "TSLA",
            status: "RESOLVED",
            directionOutcome: "INCORRECT",
            realizedReturnPercent: -8,
            expectedDirection: "UP",
            horizon: "SWING",
            setupQualityBand: null,
            causeClassification: null,
            evaluatedAt: "2026-08-11T00:00:00.000Z",
          },
          {
            radarSituationId: "r3",
            symbol: "MSFT",
            status: "RESOLVED",
            directionOutcome: "CORRECT",
            realizedReturnPercent: 5,
            expectedDirection: "UP",
            horizon: "SWING",
            setupQualityBand: "HIGH_QUALITY",
            causeClassification: "EARNINGS",
            evaluatedAt: "2026-08-12T00:00:00.000Z",
          },
          {
            radarSituationId: "r4",
            symbol: "NVDA",
            status: "PENDING",
            directionOutcome: "UNKNOWN",
            realizedReturnPercent: null,
            expectedDirection: "UP",
            horizon: "SWING",
            setupQualityBand: null,
            causeClassification: null,
            evaluatedAt: "2026-08-13T00:00:00.000Z",
          },
        ],
      }),
    );

    const result = await getFailureAnalysis();

    expect(result.totalIncorrect).toBe(2);
    expect(result.worstFailures[0].symbol).toBe("TSLA");
    expect(result.worstFailures[1].symbol).toBe("AAPL");
    expect(result.byCauseClassification).toEqual({ EARNINGS: 1, none: 1 });
    expect(result.bySetupQualityBand).toEqual({ HIGH_QUALITY: 1, none: 1 });
  });
});

describe("getPerformanceScorecard", () => {
  const CALIBRATION = {
    generatedAt: "2026-08-15T00:00:00.000Z",
    totalEvaluations: 10,
    resolvedEvaluations: 8,
    overall: { key: "overall", sampleSize: 8, correctCount: 6, incorrectCount: 2, flatCount: 0, unknownCount: 0, hitRatePercent: 75, averageRealizedReturnPercent: 1.2 },
    bySetupQuality: [],
    byCauseClassification: [],
    byHorizon: [],
  };

  it("marks the pipeline healthy when the last run was recent", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({}));
    vi.mocked(getCalibrationReport).mockResolvedValue(CALIBRATION);
    vi.mocked(getOrchestrationDiagnostics).mockResolvedValue({
      lastRunAt: new Date().toISOString(),
      last24h: { succeeded: 1, failed: 0, skipped: 0 },
      jobBacklog: { pending: 0, running: 0 },
      recentFailures: [],
    });

    const result = await getPerformanceScorecard();

    expect(result.pipelineHealthy).toBe(true);
    expect(result.calibration).toEqual(CALIBRATION);
  });

  it("marks the pipeline unhealthy when the last run is stale or missing", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({}));
    vi.mocked(getCalibrationReport).mockResolvedValue(CALIBRATION);
    vi.mocked(getOrchestrationDiagnostics).mockResolvedValue({
      lastRunAt: null,
      last24h: { succeeded: 0, failed: 0, skipped: 0 },
      jobBacklog: { pending: 0, running: 0 },
      recentFailures: [],
    });

    const result = await getPerformanceScorecard();

    expect(result.pipelineHealthy).toBe(false);
  });
});

describe("getPortfolioResearchReport", () => {
  it("joins buy-family decisions to their symbol's most recent resolved outcome", async () => {
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        decisionSnapshots: [
          { user_id: "u1", symbol: "AAPL", action: "CONSIDER_BUYING", observed_at: "2026-08-10T00:00:00.000Z" },
          { user_id: "u2", symbol: "TSLA", action: "CONSIDER_ADDING", observed_at: "2026-08-10T00:00:00.000Z" },
          // Not a buy-family action -- must be excluded from buySignalCount.
          { user_id: "u1", symbol: "MSFT", action: "STAY_AWAY", observed_at: "2026-08-10T00:00:00.000Z" },
          // Buy-family but no matching evaluation -- must not count as matched.
          { user_id: "u3", symbol: "NVDA", action: "CONSIDER_BUYING", observed_at: "2026-08-10T00:00:00.000Z" },
        ],
        outcomeEvaluations: [
          { symbol: "AAPL", status: "RESOLVED", directionOutcome: "CORRECT" },
          { symbol: "TSLA", status: "RESOLVED", directionOutcome: "INCORRECT" },
          { symbol: "GOOGL", status: "RESOLVED", directionOutcome: "CORRECT" },
        ],
      }),
    );

    const result = await getPortfolioResearchReport();

    expect(result.buySignalCount).toBe(3);
    expect(result.matchedToOutcome).toBe(2);
    expect(result.favorableCount).toBe(1);
    expect(result.unfavorableCount).toBe(1);
    expect(result.favorableRatePercent).toBe(50);
  });

  it("degrades to the honest empty shape on a query failure", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ throwOn: "decision_snapshots" }));

    const result = await getPortfolioResearchReport();

    expect(result.favorableRatePercent).toBeNull();
  });
});

describe("deriveLearningObservations", () => {
  const baseReport = {
    generatedAt: "2026-08-15T00:00:00.000Z",
    totalEvaluations: 30,
    resolvedEvaluations: 30,
    overall: { key: "overall", sampleSize: 30, correctCount: 15, incorrectCount: 15, flatCount: 0, unknownCount: 0, hitRatePercent: 50, averageRealizedReturnPercent: 0 },
    bySetupQuality: [
      { key: "HIGH_QUALITY", sampleSize: 10, correctCount: 8, incorrectCount: 2, flatCount: 0, unknownCount: 0, hitRatePercent: 80, averageRealizedReturnPercent: 2 },
      { key: "WATCHING", sampleSize: 8, correctCount: 2, incorrectCount: 6, flatCount: 0, unknownCount: 0, hitRatePercent: 25, averageRealizedReturnPercent: -1 },
      // Below the minimum sample size -- must not produce an observation.
      { key: "EARLY_SETUP", sampleSize: 2, correctCount: 0, incorrectCount: 2, flatCount: 0, unknownCount: 0, hitRatePercent: 0, averageRealizedReturnPercent: -3 },
    ],
    byCauseClassification: [],
    byHorizon: [],
  };

  it("flags a real underperforming slice with enough sample size", () => {
    const observations = deriveLearningObservations(baseReport);
    const watching = observations.find((o) => o.sliceKey === "WATCHING");

    expect(watching).toBeDefined();
    expect(watching?.hitRatePercent).toBe(25);
  });

  it("flags a real outperforming slice with enough sample size", () => {
    const observations = deriveLearningObservations(baseReport);
    const highQuality = observations.find((o) => o.sliceKey === "HIGH_QUALITY");

    expect(highQuality).toBeDefined();
  });

  it("never flags a slice below the minimum sample size, regardless of hit rate", () => {
    const observations = deriveLearningObservations(baseReport);

    expect(observations.some((o) => o.sliceKey === "EARLY_SETUP")).toBe(false);
  });
});
