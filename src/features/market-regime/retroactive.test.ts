import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/outcome-evaluation/persistence", () => ({ getOutcomeEvaluationRepository: vi.fn() }));
vi.mock("@/lib/market-data", () => ({ getHistoricalPricesForIndex: vi.fn() }));

import { getOutcomeEvaluationRepository } from "@/features/outcome-evaluation/persistence";
import { getHistoricalPricesForIndex } from "@/lib/market-data";
import { getRetroactiveRegimeReport } from "@/features/market-regime/retroactive";
import type { OutcomeEvaluation } from "@/features/outcome-evaluation/types";

function evaluation(overrides: Partial<OutcomeEvaluation> = {}): OutcomeEvaluation {
  return {
    radarSituationId: "r1",
    symbol: "AAPL",
    expectedDirection: "POSITIVE",
    horizon: "SWING",
    anchorAt: "2026-01-30T00:00:00.000Z",
    anchorPrice: 100,
    windowTradingDays: 10,
    elapsedTradingDays: 10,
    status: "RESOLVED",
    realizedReturnPercent: 5,
    directionOutcome: "CORRECT",
    mfePercent: null,
    maePercent: null,
    invalidationTimingTradingDays: null,
    setupQualityBand: null,
    causeClassification: null,
    evaluatedAt: "2026-02-10T00:00:00.000Z",
    reasonCodes: [],
    ...overrides,
  };
}

function closesFrom(prices: number[], startDate = "2026-01-01"): { date: string; price: number }[] {
  const start = new Date(startDate);
  return prices.map((price, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return { date: d.toISOString().slice(0, 10), price };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getRetroactiveRegimeReport", () => {
  it("degrades to an honest empty report when no evaluations have resolved", async () => {
    vi.mocked(getOutcomeEvaluationRepository).mockResolvedValue({
      listEvaluations: vi.fn(() => Promise.resolve([evaluation({ status: "PENDING" })])),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const report = await getRetroactiveRegimeReport();

    expect(report.dataAvailable).toBe(true);
    expect(report.resolvedEvaluationCount).toBe(0);
    expect(report.byTrend).toEqual([]);
  });

  it("degrades honestly (dataAvailable: false) when no index price data exists, never fabricating a regime", async () => {
    vi.mocked(getOutcomeEvaluationRepository).mockResolvedValue({
      listEvaluations: vi.fn(() => Promise.resolve([evaluation()])),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    vi.mocked(getHistoricalPricesForIndex).mockResolvedValue([]);

    const report = await getRetroactiveRegimeReport();

    expect(report.dataAvailable).toBe(false);
    expect(report.byTrend).toEqual([]);
  });

  it("classifies each RESOLVED evaluation's regime AT its own anchorAt, aggregates hit rate per bucket", async () => {
    // A real rally through day 90, so an evaluation anchored early (day 20)
    // sees RANGE (not enough trailing history at that point), one anchored
    // late (day 90) sees TREND_UP.
    const closes = closesFrom(Array.from({ length: 90 }, (_, i) => 100 + i));
    vi.mocked(getHistoricalPricesForIndex).mockResolvedValue(closes);
    vi.mocked(getOutcomeEvaluationRepository).mockResolvedValue({
      listEvaluations: vi.fn(() =>
        Promise.resolve([
          evaluation({ radarSituationId: "r1", anchorAt: closes[89].date, directionOutcome: "CORRECT" }),
          evaluation({ radarSituationId: "r2", anchorAt: closes[89].date, directionOutcome: "INCORRECT" }),
          evaluation({ radarSituationId: "r3", status: "PENDING" }), // excluded — not resolved
        ]),
      ),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    const report = await getRetroactiveRegimeReport();

    expect(report.resolvedEvaluationCount).toBe(2);
    const trendUp = report.byTrend.find((s) => s.key === "TREND_UP");
    expect(trendUp?.sampleSize).toBe(2);
    expect(trendUp?.correctCount).toBe(1);
    expect(trendUp?.incorrectCount).toBe(1);
    expect(trendUp?.hitRatePercent).toBeCloseTo(50);
  });
});
