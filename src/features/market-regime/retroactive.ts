import "server-only";
import { getOutcomeEvaluationRepository } from "@/features/outcome-evaluation/persistence";
import { getHistoricalPricesForIndex } from "@/lib/market-data";
import { DEFAULT_REGIME_INDEX_SYMBOL, classifyMarketRegime } from "@/features/market-regime/service";
import type { MarketTrendRegime, MarketVolatilityRegime } from "@/features/market-regime/types";
import type { OutcomeEvaluation } from "@/features/outcome-evaluation/types";

/**
 * Market Regime Lab V1 — RETROACTIVE_RESEARCH_ONLY, per this pass's own
 * naming instruction. Classifies the market regime AT EACH resolved
 * evaluation's real `anchorAt` (never "what the model would say today"),
 * using only index closes up to and including that date — the same
 * future-leakage-safe `classifyMarketRegime()` every other caller uses, so
 * this can never accidentally use hindsight. Structurally kept separate
 * from `market_regime_snapshots` (the live, admin-triggered, point-in-time
 * table) — this function never reads or writes that table, and never
 * claims to be a persisted fact, only a research-time computation over
 * already-real evaluation/price data.
 */

export type RegimeSlice = {
  key: string;
  sampleSize: number;
  correctCount: number;
  incorrectCount: number;
  hitRatePercent: number | null;
};

export type RetroactiveRegimeReport = {
  mode: "RETROACTIVE_RESEARCH_ONLY";
  indexSymbol: string;
  dataAvailable: boolean;
  resolvedEvaluationCount: number;
  byTrend: RegimeSlice[];
  byVolatility: RegimeSlice[];
  /** Regime bucket (trend) with the highest incorrect count among resolved evaluations — `null` when there are none. */
  worstTrendBucket: string | null;
};

const EMPTY_REPORT: RetroactiveRegimeReport = {
  mode: "RETROACTIVE_RESEARCH_ONLY",
  indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL,
  dataAvailable: false,
  resolvedEvaluationCount: 0,
  byTrend: [],
  byVolatility: [],
  worstTrendBucket: null,
};

function aggregate(entries: { key: string; correct: boolean }[]): RegimeSlice[] {
  const groups = new Map<string, { correctCount: number; incorrectCount: number }>();
  for (const entry of entries) {
    const group = groups.get(entry.key) ?? { correctCount: 0, incorrectCount: 0 };
    if (entry.correct) group.correctCount += 1;
    else group.incorrectCount += 1;
    groups.set(entry.key, group);
  }
  return Array.from(groups.entries())
    .map(([key, group]) => {
      const total = group.correctCount + group.incorrectCount;
      return {
        key,
        sampleSize: total,
        correctCount: group.correctCount,
        incorrectCount: group.incorrectCount,
        hitRatePercent: total > 0 ? (group.correctCount / total) * 100 : null,
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}

export async function getRetroactiveRegimeReport(): Promise<RetroactiveRegimeReport> {
  try {
    const repo = await getOutcomeEvaluationRepository();
    const evaluations = await repo.listEvaluations();
    const resolved = evaluations.filter(
      (e): e is OutcomeEvaluation & { directionOutcome: "CORRECT" | "INCORRECT" } =>
        e.status === "RESOLVED" && (e.directionOutcome === "CORRECT" || e.directionOutcome === "INCORRECT"),
    );
    if (resolved.length === 0) return { ...EMPTY_REPORT, dataAvailable: true };

    const closes = await getHistoricalPricesForIndex(DEFAULT_REGIME_INDEX_SYMBOL);
    if (closes.length === 0) return EMPTY_REPORT;

    const trendEntries: { key: MarketTrendRegime; correct: boolean }[] = [];
    const volatilityEntries: { key: MarketVolatilityRegime; correct: boolean }[] = [];
    for (const evaluation of resolved) {
      const classification = classifyMarketRegime({
        closes,
        now: evaluation.anchorAt,
        indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL,
      });
      const correct = evaluation.directionOutcome === "CORRECT";
      trendEntries.push({ key: classification.trend, correct });
      volatilityEntries.push({ key: classification.volatility, correct });
    }

    const byTrend = aggregate(trendEntries);
    const worstTrendBucket =
      byTrend.length === 0
        ? null
        : byTrend.reduce((worst, slice) => (slice.incorrectCount > worst.incorrectCount ? slice : worst)).key;

    return {
      mode: "RETROACTIVE_RESEARCH_ONLY",
      indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL,
      dataAvailable: true,
      resolvedEvaluationCount: resolved.length,
      byTrend,
      byVolatility: aggregate(volatilityEntries),
      worstTrendBucket,
    };
  } catch (error) {
    console.error("[market-regime/retroactive] getRetroactiveRegimeReport failed — degrading to empty", error);
    return EMPTY_REPORT;
  }
}
