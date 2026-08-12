import type { AssetChartPoint } from "@/lib/market-data";
import type { OutcomeEvaluationInput } from "@/features/outcome-evaluation/types";

/** Test-only fixture builders for the Outcome Evaluation module — never imported by production code. */

/** `prices[i]` is the close on trading day `i` after 2026-08-01 (weekends included for simplicity — trading-day COUNT is all this evaluator cares about, not calendar realism). */
export function buildCloses(prices: number[], startDate = "2026-08-01"): AssetChartPoint[] {
  const start = new Date(`${startDate}T00:00:00.000Z`).getTime();
  return prices.map((price, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    price,
  }));
}

export function buildOutcomeEvaluationInput(
  overrides: Partial<OutcomeEvaluationInput> = {},
): OutcomeEvaluationInput {
  return {
    radarSituationId: "radar:asset:AAPL",
    symbol: "AAPL",
    expectedDirection: "POSITIVE",
    horizon: "SWING",
    anchorAt: "2026-08-01",
    setupQualityBand: "HIGH_QUALITY",
    causeClassification: "LIKELY_DRIVER",
    closes: buildCloses([100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]),
    invalidatedAt: null,
    now: "2026-08-12",
    ...overrides,
  };
}
