import {
  computePriority,
  priorityBandFromScore,
  CONFIDENCE_MIN_USABLE,
} from "@/features/intelligence-engine/scoring";
import type {
  IntelligenceSignal,
  SignalDirection,
  SignalEntity,
  SignalEvidence,
  SignalStrength,
  EvaluatorId,
} from "@/features/intelligence-engine/types";
import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Every evaluator builds its signal(s) through this one function so priority/
 * band/status/id/createdAt are computed identically everywhere (section 6 —
 * "a single normalized signal type") — no evaluator hand-rolls its own
 * scoring. A signal whose `confidence` falls below `CONFIDENCE_MIN_USABLE`
 * (section 8) is suppressed here automatically, regardless of what the
 * caller's own suppression logic later does with `priorityBand === "SUPPRESS"`
 * — an evaluator should never need to remember that rule itself.
 */
export function finalizeSignal(input: {
  id: string;
  evaluator: EvaluatorId;
  entity: SignalEntity;
  direction: SignalDirection;
  strength: SignalStrength;
  confidence: number;
  personalImpact: number;
  novelty: number;
  headline: string;
  description: string;
  evidence: SignalEvidence[];
}): IntelligenceSignal {
  const confidence = Math.round(input.confidence);
  const belowUsableConfidence = confidence < CONFIDENCE_MIN_USABLE;

  const priority = belowUsableConfidence
    ? 0
    : computePriority({
        personalImpact: input.personalImpact,
        strength: input.strength,
        confidence,
        novelty: input.novelty,
      });

  const priorityBand = belowUsableConfidence ? "SUPPRESS" : priorityBandFromScore(priority);

  return {
    id: input.id,
    evaluator: input.evaluator,
    entity: input.entity,
    direction: input.direction,
    strength: input.strength,
    confidence,
    personalImpact: Math.round(input.personalImpact),
    priority,
    priorityBand,
    status: priorityBand === "SUPPRESS" ? "suppressed" : "active",
    headline: input.headline,
    description: input.description,
    evidence: input.evidence,
    createdAt: new Date().toISOString(),
  };
}

/** Deterministic, reproducible id — stable across a single request's evaluators for testability and for `story-engine.ts` grouping, never a random UUID. */
export function signalId(evaluator: EvaluatorId, ...parts: (string | number)[]): string {
  return [evaluator, ...parts.map((part) => String(part).toLowerCase())].join(":");
}

const TRADING_DAYS_PER_YEAR = 252;

export type VolatilityStats = {
  annualizedVolatilityPercent: number;
  historicalPercentile: number;
  observationCount: number;
};

/**
 * The Historical Volatility evaluator's core math (section 22) — extracted
 * here so `single-position-risk.ts` can reuse the same real computation as
 * supporting evidence instead of a second, slightly-different volatility
 * formula. Real daily closes in, real numbers out — returns `null` when
 * there isn't enough history for a statistically meaningful percentile
 * (never fakes one).
 *
 * Method: daily simple returns -> a rolling `window`-day annualized
 * volatility series across the whole history -> the percentile rank of the
 * *latest* rolling-volatility value within that same asset's own historical
 * rolling-volatility distribution. This answers "is this asset's current
 * volatility unusual for *this asset*", not "unusual vs. the market" (no
 * cross-asset volatility baseline exists in this app — see the DATA AUDIT).
 */
export function computeVolatilityStats(
  prices: AssetChartPoint[],
  window = 20,
  minObservations = 60,
): VolatilityStats | null {
  if (prices.length < window + minObservations) return null;

  const returns: number[] = [];
  for (let i = 1; i < prices.length; i += 1) {
    const previous = prices[i - 1].price;
    if (previous > 0) returns.push((prices[i].price - previous) / previous);
  }
  if (returns.length < window + minObservations) return null;

  const rollingAnnualizedVol: number[] = [];
  for (let start = 0; start + window <= returns.length; start += 1) {
    const slice = returns.slice(start, start + window);
    const mean = slice.reduce((sum, value) => sum + value, 0) / slice.length;
    const variance =
      slice.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (slice.length - 1);
    rollingAnnualizedVol.push(Math.sqrt(variance) * Math.sqrt(TRADING_DAYS_PER_YEAR));
  }
  if (rollingAnnualizedVol.length < minObservations) return null;

  const latest = rollingAnnualizedVol[rollingAnnualizedVol.length - 1];
  const belowOrEqual = rollingAnnualizedVol.filter((value) => value <= latest).length;
  const historicalPercentile = (belowOrEqual / rollingAnnualizedVol.length) * 100;

  return {
    annualizedVolatilityPercent: latest * 100,
    historicalPercentile,
    observationCount: rollingAnnualizedVol.length,
  };
}
