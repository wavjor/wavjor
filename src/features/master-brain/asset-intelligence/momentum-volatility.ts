import { computeVolatilityRegime } from "@/features/master-brain/market-intelligence/trend-volatility";
import { computeVolatilityStats } from "@/features/intelligence-engine/evaluators/shared";
import type { AssetChartPoint } from "@/lib/market-data";
import type {
  MomentumQuality,
  MomentumQualityState,
  VolatilityProfile,
} from "@/features/master-brain/asset-intelligence/types";
import type {
  TrendAcceleration,
  TrendDirection,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 5 §5.6/§5.8 — Momentum Quality and Volatility Profile.
 *
 * §5.6 explicitly forbids treating RSI as a second, independent momentum
 * direction/acceleration signal derived from the same underlying price
 * series already scored by Trend DNA — so `direction`/`acceleration` here
 * are always the caller-supplied Trend DNA short-term values (REUSE, not a
 * re-derivation), and RSI(14) is genuinely auxiliary: it only ever
 * contributes the `exhaustionSignal` read and the raw `rsi14` field, never
 * the primary direction call.
 *
 * Volatility Profile REUSEs Phase 4's `computeVolatilityRegime()` verbatim
 * for band/direction (asset-level volatility math is identical to index-
 * level volatility math) plus `computeVolatilityStats()`
 * (`intelligence-engine/evaluators/shared.ts`, the Historical Volatility
 * evaluator's own real percentile-rank computation) for
 * `historicalPercentile` — both REUSE_AS_IS, no parallel formula.
 */

// PROVISIONAL_CALIBRATION_DEFAULT
const RSI_PERIOD = 14;
const RSI_OVERBOUGHT = 70;
const RSI_OVERSOLD = 30;

/** Real Wilder RSI(14) over real closes — `null` when there isn't enough history, never a fabricated mid-range value. */
export function computeRsi14(closes: AssetChartPoint[]): number | null {
  const sorted = [...closes].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  if (sorted.length < RSI_PERIOD + 1) return null;

  const changes: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) changes.push(sorted[i].price - sorted[i - 1].price);

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 0; i < RSI_PERIOD; i += 1) {
    if (changes[i] > 0) avgGain += changes[i];
    else avgLoss += Math.abs(changes[i]);
  }
  avgGain /= RSI_PERIOD;
  avgLoss /= RSI_PERIOD;

  for (let i = RSI_PERIOD; i < changes.length; i += 1) {
    const change = changes[i];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;
    avgGain = (avgGain * (RSI_PERIOD - 1) + gain) / RSI_PERIOD;
    avgLoss = (avgLoss * (RSI_PERIOD - 1) + loss) / RSI_PERIOD;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return 100 - 100 / (1 + rs);
}

function classifyMomentumState(
  direction: TrendDirection,
  acceleration: TrendAcceleration,
  exhaustionSignal: boolean,
  rsi14: number | null,
): MomentumQualityState {
  if (direction === "UNKNOWN" && rsi14 === null) return "INSUFFICIENT_DATA";
  if (exhaustionSignal) return "EXHAUSTED";
  if (direction === "UP") {
    if (acceleration === "DECELERATING") return "DETERIORATING";
    return "HEALTHY";
  }
  if (direction === "DOWN") {
    if (acceleration === "DECELERATING") return "IMPROVING";
    return "DETERIORATING";
  }
  // FLAT trend: a strongly extended RSI while price itself is flat is a
  // genuine conflict (momentum indicator disagreeing with price structure);
  // an RSI inside the neutral band with a flat trend is honestly NEUTRAL,
  // not a fabricated healthy/deteriorating call.
  if (rsi14 !== null && (rsi14 >= RSI_OVERBOUGHT || rsi14 <= RSI_OVERSOLD)) return "CONFLICTED";
  return "NEUTRAL";
}

export function computeMomentumQuality(
  closes: AssetChartPoint[],
  trendShortTermDirection: TrendDirection,
  trendAcceleration: TrendAcceleration,
  previousDirection: TrendDirection | null,
  previousPersistenceTicks: number,
): MomentumQuality {
  const rsi14 = computeRsi14(closes);
  const exhaustionSignal =
    rsi14 !== null &&
    ((trendShortTermDirection === "UP" &&
      rsi14 >= RSI_OVERBOUGHT &&
      trendAcceleration === "DECELERATING") ||
      (trendShortTermDirection === "DOWN" &&
        rsi14 <= RSI_OVERSOLD &&
        trendAcceleration === "DECELERATING"));

  const state = classifyMomentumState(
    trendShortTermDirection,
    trendAcceleration,
    exhaustionSignal,
    rsi14,
  );
  const persistenceTicks =
    previousDirection === null
      ? 1
      : previousDirection === trendShortTermDirection
        ? previousPersistenceTicks + 1
        : 1;

  const reasons = [
    `state:${state.toLowerCase()}`,
    `direction:${trendShortTermDirection.toLowerCase()}`,
  ];
  if (rsi14 !== null) reasons.push(`rsi14:${rsi14.toFixed(1)}`);
  if (exhaustionSignal) reasons.push("exhaustion-signal");

  return {
    state,
    direction: trendShortTermDirection,
    persistenceTicks,
    acceleration: trendAcceleration,
    rsi14,
    exhaustionSignal,
    reasons,
  };
}

export function computeVolatilityProfile(closes: AssetChartPoint[]): VolatilityProfile {
  const regime = computeVolatilityRegime(closes);
  const stats = computeVolatilityStats(closes);
  return {
    band: regime.band,
    direction: regime.direction,
    shortWindowDailyVolPercent: regime.shortWindowDailyVolPercent,
    longWindowDailyVolPercent: regime.longWindowDailyVolPercent,
    historicalPercentile: stats?.historicalPercentile ?? null,
    reasons: regime.reasons,
  };
}
