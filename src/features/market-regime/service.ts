import type { AssetChartPoint, MarketRegimeClassification, MarketTrendRegime, MarketVolatilityRegime } from "@/features/market-regime/types";

/**
 * Market Regime Lab V1 (Pre-Phase-31 completion pass) — pure logic, zero
 * I/O. Real, deterministic thresholds applied to REAL realized index
 * returns/volatility (never an invented label): trend from the trailing
 * window's total return, volatility from the trailing window's daily-
 * return standard deviation. These threshold VALUES are a reasonable,
 * disclosed starting classification, not tuned against this app's own
 * historical outcomes (doing so would need a real backtest this pass
 * doesn't have the data for) — treat them as a first cut, not a
 * calibrated model.
 *
 * FUTURE-LEAKAGE SAFETY: `classifyMarketRegime` filters `closes` to
 * `date <= now` before touching anything else — a caller that (accidentally
 * or otherwise) passes closes beyond `now` can never influence the
 * classification. This is the one property the future-leakage tests exist
 * to prove.
 */

export const TREND_WINDOW_TRADING_DAYS = 60;
export const VOLATILITY_WINDOW_TRADING_DAYS = 20;
/** S&P 500 via `lib/market-data.ts`'s existing `MAJOR_INDICES` map (Phase 5B) — no new provider, no new symbol. */
export const DEFAULT_REGIME_INDEX_SYMBOL = "SPX";

const TREND_THRESHOLD_PERCENT = 5;
const LOW_VOL_DAILY_THRESHOLD_PERCENT = 0.8;
const HIGH_VOL_DAILY_THRESHOLD_PERCENT = 2;

function classifyTrend(totalReturnPercent: number | null): MarketTrendRegime {
  if (totalReturnPercent === null) return "RANGE"; // honest fallback — not enough data to call a trend
  if (totalReturnPercent >= TREND_THRESHOLD_PERCENT) return "TREND_UP";
  if (totalReturnPercent <= -TREND_THRESHOLD_PERCENT) return "TREND_DOWN";
  return "RANGE";
}

function classifyVolatility(dailyVolatilityPercent: number | null): MarketVolatilityRegime {
  if (dailyVolatilityPercent === null) return "NORMAL_VOL"; // honest fallback
  if (dailyVolatilityPercent < LOW_VOL_DAILY_THRESHOLD_PERCENT) return "LOW_VOL";
  if (dailyVolatilityPercent > HIGH_VOL_DAILY_THRESHOLD_PERCENT) return "HIGH_VOL";
  return "NORMAL_VOL";
}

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

export function classifyMarketRegime(params: {
  closes: AssetChartPoint[];
  now: string;
  indexSymbol: string;
  trendWindowTradingDays?: number;
  volatilityWindowTradingDays?: number;
}): MarketRegimeClassification {
  const trendWindow = params.trendWindowTradingDays ?? TREND_WINDOW_TRADING_DAYS;
  const volWindow = params.volatilityWindowTradingDays ?? VOLATILITY_WINDOW_TRADING_DAYS;

  // Future-leakage safety — see this module's own doc comment.
  const pointInTimeCloses = params.closes
    .filter((point) => Date.parse(point.date) <= Date.parse(params.now))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

  const trendSlice = pointInTimeCloses.slice(-trendWindow);
  const totalReturnPercent =
    trendSlice.length >= 2 && trendSlice[0].price > 0
      ? ((trendSlice[trendSlice.length - 1].price - trendSlice[0].price) / trendSlice[0].price) * 100
      : null;

  const volSlice = pointInTimeCloses.slice(-volWindow);
  const dailyVolatilityPercent = standardDeviation(dailyReturnsPercent(volSlice));

  return {
    trend: classifyTrend(totalReturnPercent),
    volatility: classifyVolatility(dailyVolatilityPercent),
    indexSymbol: params.indexSymbol,
    windowTradingDays: trendWindow,
    totalReturnPercent,
    dailyVolatilityPercent,
  };
}
