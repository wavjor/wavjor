import { computeMomentum } from "@/features/market-intelligence/metrics";
import type { AssetChartPoint } from "@/lib/market-data";
import type {
  TimeframeTrend,
  TrendAcceleration,
  TrendAlignment,
  TrendDirection,
  TrendMaturity,
  TrendStructure,
  VolatilityBand,
  VolatilityDirection,
  VolatilityRegimeState,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 §4.3/§4.5 — trend structure and volatility regime,
 * both computed purely from real index closes (never RSI/MACD as the
 * definition — §4.3). ADAPTs the real-return/real-volatility math
 * `market-regime/service.ts` already proved out (`classifyMarketRegime`'s
 * own trailing-window-return / daily-return-stddev approach), extended
 * from that module's single 2-band trend + 3-band volatility read into the
 * genuinely multi-timeframe, hierarchical structure this phase requires.
 * `market-regime/service.ts` itself is left completely untouched — this is
 * a new, independent computation over the same class of real input, not a
 * modification of a frozen engine.
 *
 * Zero I/O: every function here takes already-fetched `AssetChartPoint[]`
 * (via `getHistoricalPricesForIndex()` at the caller boundary, exactly
 * like `market-regime/live.ts` already does) — never fetches itself.
 */

// PROVISIONAL_CALIBRATION_DEFAULT — trading-day windows for the 3
// timeframes. Not backtested/product-approved; a reasonable first cut
// (short ~2 weeks, medium mirrors market-regime's own 60D window, long
// ~9 months), same "first cut, not a calibrated model" honesty
// `market-regime/service.ts`'s own doc comment already establishes.
export const TREND_SHORT_WINDOW_TRADING_DAYS = 10;
export const TREND_MEDIUM_WINDOW_TRADING_DAYS = 60;
export const TREND_LONG_WINDOW_TRADING_DAYS = 180;

// PROVISIONAL_CALIBRATION_DEFAULT — return-magnitude thresholds (percentage
// points) for calling a timeframe UP/DOWN vs FLAT. Smaller windows need a
// smaller bar to ever register as trending at all.
const SHORT_TREND_THRESHOLD_PERCENT = 2.5;
const MEDIUM_TREND_THRESHOLD_PERCENT = 5;
const LONG_TREND_THRESHOLD_PERCENT = 8;

function classifyDirection(returnPercent: number | null, thresholdPercent: number): TrendDirection {
  if (returnPercent === null) return "UNKNOWN";
  if (returnPercent >= thresholdPercent) return "UP";
  if (returnPercent <= -thresholdPercent) return "DOWN";
  return "FLAT";
}

function timeframeTrend(
  closes: AssetChartPoint[],
  windowTradingDays: number,
  thresholdPercent: number,
): TimeframeTrend {
  const returnPercent = computeMomentum(closes, windowTradingDays);
  return {
    direction: classifyDirection(returnPercent, thresholdPercent),
    returnPercent,
    windowTradingDays,
  };
}

/**
 * Hierarchical agreement (§4.3's explicit requirement — never a naive
 * average of the three directions).
 */
function resolveAlignment(
  short: TimeframeTrend,
  medium: TimeframeTrend,
  long: TimeframeTrend,
): TrendAlignment {
  if (
    short.direction === "UNKNOWN" ||
    medium.direction === "UNKNOWN" ||
    long.direction === "UNKNOWN"
  ) {
    return "INSUFFICIENT_DATA";
  }
  if (short.direction === medium.direction && medium.direction === long.direction) {
    return "FULL_AGREEMENT";
  }
  // Long-term structure is intact (medium agrees with long) but the short
  // term is moving the other way — a countertrend move inside a still-intact
  // structure, distinguishable from a genuine reversal.
  if (medium.direction === long.direction && short.direction !== long.direction) {
    return "SHORT_TERM_COUNTERTREND";
  }
  // Short and medium have already turned together, but the long-term
  // window hasn't confirmed yet — an early move, not yet a confirmed
  // regime change.
  if (short.direction === medium.direction && medium.direction !== long.direction) {
    return "SHORT_TERM_LEADING";
  }
  return "DIVERGENT";
}

function resolveMaturity(alignment: TrendAlignment, long: TimeframeTrend): TrendMaturity {
  if (alignment === "INSUFFICIENT_DATA" || long.direction === "FLAT") return "UNKNOWN";
  if (alignment === "SHORT_TERM_LEADING") return "EARLY";
  if (alignment === "FULL_AGREEMENT") return "MID";
  if (alignment === "SHORT_TERM_COUNTERTREND") return "LATE";
  return "UNKNOWN";
}

function resolveAcceleration(short: TimeframeTrend, medium: TimeframeTrend): TrendAcceleration {
  if (short.returnPercent === null || medium.returnPercent === null) return "UNKNOWN";
  // Per-trading-day pace of each window — comparable across different
  // window lengths, unlike raw total returns.
  const shortPace = short.returnPercent / short.windowTradingDays;
  const mediumPace = medium.returnPercent / medium.windowTradingDays;
  const paceDelta = shortPace - mediumPace;
  const STEADY_BAND = 0.05; // PROVISIONAL_CALIBRATION_DEFAULT — percent-per-day
  if (Math.abs(paceDelta) < STEADY_BAND) return "STEADY";
  // Accelerating means the recent pace is moving further in the SAME
  // direction as the medium-term trend, not merely "faster in any direction".
  const sameSign = Math.sign(shortPace) === Math.sign(mediumPace) || mediumPace === 0;
  if (sameSign && Math.abs(shortPace) > Math.abs(mediumPace)) return "ACCELERATING";
  return "DECELERATING";
}

export function computeTrendStructure(closes: AssetChartPoint[]): TrendStructure {
  const shortTerm = timeframeTrend(
    closes,
    TREND_SHORT_WINDOW_TRADING_DAYS,
    SHORT_TREND_THRESHOLD_PERCENT,
  );
  const mediumTerm = timeframeTrend(
    closes,
    TREND_MEDIUM_WINDOW_TRADING_DAYS,
    MEDIUM_TREND_THRESHOLD_PERCENT,
  );
  const longTerm = timeframeTrend(
    closes,
    TREND_LONG_WINDOW_TRADING_DAYS,
    LONG_TREND_THRESHOLD_PERCENT,
  );
  const alignment = resolveAlignment(shortTerm, mediumTerm, longTerm);
  const strength =
    longTerm.returnPercent === null
      ? 0
      : Math.max(0, Math.min(100, Math.round(Math.abs(longTerm.returnPercent) * 5)));

  const reasons = [`alignment:${alignment.toLowerCase()}`];
  if (shortTerm.direction !== "UNKNOWN")
    reasons.push(`short-term:${shortTerm.direction.toLowerCase()}`);
  if (mediumTerm.direction !== "UNKNOWN")
    reasons.push(`medium-term:${mediumTerm.direction.toLowerCase()}`);
  if (longTerm.direction !== "UNKNOWN")
    reasons.push(`long-term:${longTerm.direction.toLowerCase()}`);

  return {
    shortTerm,
    mediumTerm,
    longTerm,
    alignment,
    strength,
    maturity: resolveMaturity(alignment, longTerm),
    acceleration: resolveAcceleration(shortTerm, mediumTerm),
    reasons,
  };
}

// PROVISIONAL_CALIBRATION_DEFAULT — volatility windows and band thresholds.
// Reuses market-regime/service.ts's 20-trading-day short window verbatim
// (`VOLATILITY_WINDOW_TRADING_DAYS`) but is an independent constant here —
// see this module's own doc comment for why it's not imported directly.
export const VOL_SHORT_WINDOW_TRADING_DAYS = 20;
export const VOL_LONG_WINDOW_TRADING_DAYS = 60;

const VOL_LOW_THRESHOLD_PERCENT = 0.8;
const VOL_HIGH_THRESHOLD_PERCENT = 2.0;
const VOL_STRESS_THRESHOLD_PERCENT = 3.5;
/** Short-vs-long window ratio band for calling volatility "stable" rather than compressing/expanding. */
const VOL_DIRECTION_STABLE_RATIO_BAND = 0.15;

function dailyReturnsPercent(closes: AssetChartPoint[]): number[] {
  const returns: number[] = [];
  for (let i = 1; i < closes.length; i += 1) {
    const previous = closes[i - 1].price;
    if (previous > 0) returns.push(((closes[i].price - previous) / previous) * 100);
  }
  return returns;
}

function standardDeviation(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function classifyBand(dailyVolPercent: number | null): VolatilityBand {
  if (dailyVolPercent === null) return "NORMAL";
  if (dailyVolPercent >= VOL_STRESS_THRESHOLD_PERCENT) return "STRESS";
  if (dailyVolPercent >= VOL_HIGH_THRESHOLD_PERCENT) return "HIGH";
  if (dailyVolPercent < VOL_LOW_THRESHOLD_PERCENT) return "LOW";
  return "NORMAL";
}

export function computeVolatilityRegime(closes: AssetChartPoint[]): VolatilityRegimeState {
  const sorted = [...closes].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const shortSlice = sorted.slice(-VOL_SHORT_WINDOW_TRADING_DAYS);
  const longSlice = sorted.slice(-VOL_LONG_WINDOW_TRADING_DAYS);

  const shortWindowDailyVolPercent = standardDeviation(dailyReturnsPercent(shortSlice));
  const longWindowDailyVolPercent = standardDeviation(dailyReturnsPercent(longSlice));

  let direction: VolatilityDirection = "UNKNOWN";
  if (
    shortWindowDailyVolPercent !== null &&
    longWindowDailyVolPercent !== null &&
    longWindowDailyVolPercent > 0
  ) {
    const ratio = shortWindowDailyVolPercent / longWindowDailyVolPercent;
    if (Math.abs(ratio - 1) < VOL_DIRECTION_STABLE_RATIO_BAND) direction = "STABLE";
    else if (ratio < 1) direction = "COMPRESSING";
    else direction = "EXPANDING";
  }

  const band = classifyBand(shortWindowDailyVolPercent);
  const reasons = [`band:${band.toLowerCase()}`, `direction:${direction.toLowerCase()}`];

  return { band, direction, shortWindowDailyVolPercent, longWindowDailyVolPercent, reasons };
}
