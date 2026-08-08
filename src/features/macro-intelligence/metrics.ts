import type { FredObservation } from "@/features/macro-intelligence/fred-adapter";
import type {
  MacroInflationTrend,
  MacroLevelTrend,
  YieldCurveRegime,
} from "@/features/macro-intelligence/types";

/**
 * Phase 5E — pure, deterministic metric/classification helpers. No I/O, no
 * AI, every threshold below is an explicit, named, tested constant — never
 * a magic number inlined at the call site. Mirrors `market-intelligence/
 * metrics.ts`'s own "pure functions only" discipline.
 */

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export type LatestAndPrevious = { latest: FredObservation; previous: FredObservation | null };

/** `observations` must already be ascending-by-date (`fred-adapter.ts`'s contract). `previous` is the release immediately before `latest` in the already-missing-filtered series — i.e. the true prior release, not a fixed calendar offset. */
export function latestAndPrevious(observations: FredObservation[]): LatestAndPrevious | null {
  if (observations.length === 0) return null;
  const latest = observations[observations.length - 1];
  const previous = observations.length >= 2 ? observations[observations.length - 2] : null;
  return { latest, previous };
}

export function findObservationByDate(
  observations: FredObservation[],
  date: string,
): FredObservation | null {
  return observations.find((observation) => observation.date === date) ?? null;
}

/** FRED's macro series always date to the 1st of the month — subtracting whole months and re-anchoring to the 1st always lands on a real FRED observation date when one exists, no fuzzy date matching required. */
export function subtractMonths(isoDate: string, months: number): string {
  const [year, month] = isoDate.split("-").map(Number);
  const totalMonths = year * 12 + (month - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-01`;
}

/**
 * `(latest / (latest - 12 months)) - 1`, as a percent. Returns `null` when
 * either the anchor observation or its 12-months-prior counterpart isn't in
 * `observations` (an honest "can't support this fact" rather than a guess)
 * — including when the prior value is exactly `0` (a percent change would
 * be undefined/infinite, not a real number).
 */
export function computeYoyChange(
  observations: FredObservation[],
  anchorDate: string,
): number | null {
  const anchor = findObservationByDate(observations, anchorDate);
  if (!anchor) return null;
  const priorDate = subtractMonths(anchorDate, 12);
  const prior = findObservationByDate(observations, priorDate);
  if (!prior || prior.value === 0) return null;
  return ((anchor.value - prior.value) / prior.value) * 100;
}

/** Percentage-point band treated as "no real trend" for a rate/level series compared release-over-release — FEDFUNDS' effective rate can drift a few basis points month to month with no policy change behind it. */
export const RATE_TREND_STABLE_BAND = 0.05;

export function classifyRateTrend(change: number): MacroLevelTrend {
  if (change > RATE_TREND_STABLE_BAND) return "RISING";
  if (change < -RATE_TREND_STABLE_BAND) return "FALLING";
  return "STABLE";
}

/** Percentage-point band treated as "no real trend" for month-over-month movement in a YoY inflation rate — ordinary reporting noise at that scale, not a genuine acceleration/deceleration. */
export const INFLATION_TREND_STABLE_BAND = 0.1;

export function classifyInflationTrend(
  latestYoy: number,
  previousYoy: number,
): MacroInflationTrend {
  const delta = latestYoy - previousYoy;
  if (delta > INFLATION_TREND_STABLE_BAND) return "ACCELERATING";
  if (delta < -INFLATION_TREND_STABLE_BAND) return "DECELERATING";
  return "STABLE";
}

/** Spread (percentage points) below which the curve counts as structurally FLAT rather than a genuinely positive/NORMAL slope — a conservative 25 basis point band, not a bare `>= 0` cutoff. */
export const YIELD_CURVE_FLAT_BAND = 0.25;

export function classifyYieldCurveRegime(spreadPercent: number): YieldCurveRegime {
  if (spreadPercent < 0) return "INVERTED";
  if (spreadPercent < YIELD_CURVE_FLAT_BAND) return "FLAT";
  return "NORMAL";
}
