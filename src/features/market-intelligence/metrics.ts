import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Phase 5B — pure, deterministic market-metric math. Every function here
 * takes already-fetched data (never calls FMP/Supabase/AI itself) and
 * returns `null` whenever the required history is insufficient — "insufficient/
 * unknown" is always preferred over a fabricated or statistically weak
 * number, matching `evaluators/shared.ts`'s own `computeVolatilityStats()`
 * discipline exactly. `AssetChartPoint[]` inputs are assumed oldest-first,
 * the same ordering `lib/market-data.ts`'s historical-price functions
 * already produce.
 */

/** A meaningful minimum overlapping sample for a Pearson correlation — same order of magnitude as `computeVolatilityStats()`'s own 20-day rolling window, chosen for internal consistency rather than a second, unrelated constant. */
export const MIN_CORRELATION_OVERLAP = 20;

/** Minimum real observations required before a derived 52-week range is treated as meaningful — a handful of days can't stand in for a year of trading. */
export const MIN_OBSERVATIONS_FOR_52W = 20;

/** ~52 weeks of US trading days — matches `evaluators/shared.ts`'s own `TRADING_DAYS_PER_YEAR`. */
const TRADING_DAYS_52W = 252;

/**
 * Simple (not log) return over the trailing `windowTradingDays` trading
 * days, as a percentage. Requires at least `windowTradingDays + 1` real
 * observations (the window's start point plus the current point) — never
 * fabricates a result from a shorter series. Positive `windowTradingDays`
 * only; the closes array must already be sorted oldest-first.
 */
export function computeMomentum(
  closes: AssetChartPoint[],
  windowTradingDays: number,
): number | null {
  if (windowTradingDays <= 0) return null;
  if (closes.length < windowTradingDays + 1) return null;

  const latest = closes[closes.length - 1].price;
  const start = closes[closes.length - 1 - windowTradingDays].price;
  if (!(start > 0)) return null;

  return ((latest - start) / start) * 100;
}

/**
 * The real trailing 52-week (close-price-only) high/low, derived from
 * whatever real historical-close history is already available — never a
 * second fetch. This is a CLOSE-price range, not the intraday high/low FMP's
 * profile endpoint reports; that distinction is deliberate (see
 * `builder.ts`'s own doc comment for why this phase derives it this way
 * instead of fetching profile data per holding). Returns `null` below
 * `MIN_OBSERVATIONS_FOR_52W` real observations.
 */
export function computeTrailing52WeekRange(
  closes: AssetChartPoint[],
): { low: number; high: number } | null {
  if (closes.length < MIN_OBSERVATIONS_FOR_52W) return null;

  const window = closes.slice(-TRADING_DAYS_52W);
  let low = Infinity;
  let high = -Infinity;
  for (const point of window) {
    if (point.price < low) low = point.price;
    if (point.price > high) high = point.price;
  }
  if (!Number.isFinite(low) || !Number.isFinite(high)) return null;
  return { low, high };
}

/**
 * Normalizes `currentPrice` into its position within `[yearLow, yearHigh]`:
 * 0 = at/below the low, 1 = at/above the high. `currentPrice` is clamped
 * into the range rather than allowed to exceed [0,1] — a real range computed
 * from a slightly different window than the current quote can legitimately
 * put price a hair outside it, and clamping is the honest, safe response,
 * never a crash or a nonsensical >1/<0 value. Returns `null` for an
 * invalid or degenerate range (`yearHigh <= yearLow`, or either bound
 * missing) — a zero-width range has no meaningful "position" within it.
 */
export function computePosition52W(
  currentPrice: number,
  yearLow: number | null,
  yearHigh: number | null,
): number | null {
  if (yearLow === null || yearHigh === null) return null;
  if (!(yearHigh > yearLow)) return null;

  const clamped = Math.min(yearHigh, Math.max(yearLow, currentPrice));
  return (clamped - yearLow) / (yearHigh - yearLow);
}

/**
 * Builds a `date -> price` lookup — the join key `computeBenchmarkRelativeReturn`
 * uses for genuine date-aligned comparison instead of trusting that two
 * independently-fetched series share the same trading-day count (they often
 * won't: a US benchmark and a BIST holding, for instance, don't share a
 * holiday calendar).
 */
function priceByDate(closes: AssetChartPoint[]): Map<string, number> {
  return new Map(closes.map((point) => [point.date, point.price]));
}

/**
 * Asset return minus benchmark return, both computed over the EXACT same
 * pair of calendar dates (the asset's own latest date, and its date
 * `windowTradingDays` trading days back) — never two windows that merely
 * have the same LENGTH. If the benchmark series doesn't have a real price
 * on either of those exact dates (e.g. a market-holiday mismatch between
 * the asset's exchange and the benchmark's), this returns `null` rather
 * than silently substituting a nearby date — "insufficient" is always
 * preferred over an unaligned comparison.
 */
export function computeBenchmarkRelativeReturn(
  assetCloses: AssetChartPoint[],
  benchmarkCloses: AssetChartPoint[],
  windowTradingDays: number,
): { assetReturn: number; benchmarkReturn: number; relativeReturn: number } | null {
  if (windowTradingDays <= 0) return null;
  if (assetCloses.length < windowTradingDays + 1) return null;

  const latestPoint = assetCloses[assetCloses.length - 1];
  const startPoint = assetCloses[assetCloses.length - 1 - windowTradingDays];
  if (!(startPoint.price > 0)) return null;

  const benchmarkByDate = priceByDate(benchmarkCloses);
  const benchmarkLatest = benchmarkByDate.get(latestPoint.date);
  const benchmarkStart = benchmarkByDate.get(startPoint.date);
  if (benchmarkLatest === undefined || benchmarkStart === undefined) return null;
  if (!(benchmarkStart > 0)) return null;

  const assetReturn = ((latestPoint.price - startPoint.price) / startPoint.price) * 100;
  const benchmarkReturn = ((benchmarkLatest - benchmarkStart) / benchmarkStart) * 100;

  return { assetReturn, benchmarkReturn, relativeReturn: assetReturn - benchmarkReturn };
}

/**
 * Market Intelligence V2 Phase 2 — the honest outperform/neutral/underperform
 * read on an already-computed `BENCHMARK_RELATIVE_RETURN` (excess-return)
 * value. `1.5` percentage points is the same conservative "moved together
 * vs diverged" band `sector-intelligence/metrics.ts`'s `ALIGNED_BAND_PERCENT`
 * already uses for the analogous asset-vs-sector-proxy question — kept as
 * its own local constant (not imported) rather than introducing a
 * market-intelligence -> sector-intelligence dependency where none exists
 * today; both modules independently converge on the same real-world
 * threshold rather than sharing code that would only save one line.
 */
export const RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT = 1.5;

export type RelativeStrengthClassification = "OUTPERFORMING" | "NEUTRAL" | "UNDERPERFORMING";

/** Pure classification over an already-computed excess-return value — never a second computation of the return itself. `null` in, `null` out: an unavailable relative return can never be silently treated as "neutral" (that would be a fabricated claim, not an honest "unknown"). */
export function classifyRelativeStrength(
  excessReturnPercent: number | null,
): RelativeStrengthClassification | null {
  if (excessReturnPercent === null) return null;
  if (excessReturnPercent > RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT) return "OUTPERFORMING";
  if (excessReturnPercent < -RELATIVE_STRENGTH_ALIGNED_BAND_PERCENT) return "UNDERPERFORMING";
  return "NEUTRAL";
}

/** Day-over-day simple returns, keyed by the LATER date of each consecutive pair — the join key `computeCorrelation` aligns two series on. */
function dailyReturnsByDate(closes: AssetChartPoint[]): Map<string, number> {
  const returns = new Map<string, number>();
  for (let i = 1; i < closes.length; i += 1) {
    const previous = closes[i - 1].price;
    if (previous > 0) {
      returns.set(closes[i].date, (closes[i].price - previous) / previous);
    }
  }
  return returns;
}

/**
 * Deterministic Pearson correlation coefficient between two assets' daily
 * returns, aligned by real calendar date (never by raw index position —
 * two independently-fetched series can have different lengths/holiday
 * calendars). Requires at least `MIN_CORRELATION_OVERLAP` overlapping
 * return observations; below that, returns `null` ("insufficient") rather
 * than a statistically meaningless coefficient from a handful of points.
 * Also returns `null` when either series has zero variance (e.g. a flat
 * price, or a series that's simulated-constant) — the correlation of a
 * constant with anything is mathematically undefined, never silently
 * treated as 0. The result is clamped to `[-1, 1]` as a defensive guard
 * against floating-point overshoot, never because the raw math can exceed
 * that range.
 */
export function computeCorrelation(
  aCloses: AssetChartPoint[],
  bCloses: AssetChartPoint[],
  minOverlap: number = MIN_CORRELATION_OVERLAP,
): number | null {
  const aReturns = dailyReturnsByDate(aCloses);
  const bReturns = dailyReturnsByDate(bCloses);

  const aligned: { a: number; b: number }[] = [];
  for (const [date, aReturn] of aReturns) {
    const bReturn = bReturns.get(date);
    if (bReturn !== undefined) aligned.push({ a: aReturn, b: bReturn });
  }
  if (aligned.length < minOverlap) return null;

  const meanA = aligned.reduce((sum, pair) => sum + pair.a, 0) / aligned.length;
  const meanB = aligned.reduce((sum, pair) => sum + pair.b, 0) / aligned.length;

  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (const pair of aligned) {
    const deltaA = pair.a - meanA;
    const deltaB = pair.b - meanB;
    covariance += deltaA * deltaB;
    varianceA += deltaA * deltaA;
    varianceB += deltaB * deltaB;
  }

  if (varianceA === 0 || varianceB === 0) return null;

  const correlation = covariance / Math.sqrt(varianceA * varianceB);
  return Math.max(-1, Math.min(1, correlation));
}
