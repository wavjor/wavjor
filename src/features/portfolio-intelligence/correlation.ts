import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Portfolio Intelligence V1 — deterministic pairwise correlation over REAL
 * historical daily closes (the same `AssetChartPoint[]` already fetched
 * once per holding in `fact-builder.ts` for the Historical Volatility
 * evaluator — never re-fetched, never a second provider call). Returns
 * `null` for a pair without enough genuinely overlapping observations
 * (aligned by date, not just array position — two holdings' price
 * histories don't necessarily start on the same day) rather than fabricate
 * a number from misaligned or thin data. Mirrors
 * `evaluators/shared.ts`'s `computeVolatilityStats` discipline (same
 * `minObservations` default) so "enough history" means the same thing
 * everywhere in this app.
 */

const MIN_OVERLAPPING_OBSERVATIONS = 60;
/** Above this |r|, two holdings are flagged as likely to behave similarly under stress — a documented default, not a statistical law. */
export const HIDDEN_OVERLAP_THRESHOLD = 0.7;

export type HoldingPriceSeries = { symbol: string; historicalPrices: AssetChartPoint[] };

export type CorrelationPair = {
  symbolA: string;
  symbolB: string;
  correlation: number;
  observationCount: number;
};

export type PortfolioCorrelationResult = {
  status: "COMPUTED" | "INSUFFICIENT_DATA";
  pairs: CorrelationPair[];
  /** Pairs at/above `HIDDEN_OVERLAP_THRESHOLD` — "these positions may behave similarly during market stress," never framed as causal. */
  hiddenOverlapPairs: CorrelationPair[];
};

function dailyReturnsByDate(prices: AssetChartPoint[]): Map<string, number> {
  const sorted = [...prices].sort((a, b) => a.date.localeCompare(b.date));
  const returns = new Map<string, number>();
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1].price;
    if (previous > 0) returns.set(sorted[i].date, (sorted[i].price - previous) / previous);
  }
  return returns;
}

function pearsonCorrelation(a: number[], b: number[]): number | null {
  if (a.length !== b.length || a.length === 0) return null;
  const meanA = a.reduce((sum, v) => sum + v, 0) / a.length;
  const meanB = b.reduce((sum, v) => sum + v, 0) / b.length;
  let covariance = 0;
  let varianceA = 0;
  let varianceB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    covariance += da * db;
    varianceA += da * da;
    varianceB += db * db;
  }
  if (varianceA === 0 || varianceB === 0) return null; // a constant series has no defined correlation
  return covariance / Math.sqrt(varianceA * varianceB);
}

function correlateOne(holdingA: HoldingPriceSeries, holdingB: HoldingPriceSeries): CorrelationPair | null {
  const returnsA = dailyReturnsByDate(holdingA.historicalPrices);
  const returnsB = dailyReturnsByDate(holdingB.historicalPrices);
  const sharedDates = [...returnsA.keys()].filter((date) => returnsB.has(date)).sort();
  if (sharedDates.length < MIN_OVERLAPPING_OBSERVATIONS) return null;

  const seriesA = sharedDates.map((date) => returnsA.get(date)!);
  const seriesB = sharedDates.map((date) => returnsB.get(date)!);
  const correlation = pearsonCorrelation(seriesA, seriesB);
  if (correlation === null) return null;

  return {
    symbolA: holdingA.symbol,
    symbolB: holdingB.symbol,
    correlation: Math.round(correlation * 1000) / 1000,
    observationCount: sharedDates.length,
  };
}

/**
 * Every unique pair, symbol order stable (uppercased, alphabetical) so a
 * caller never sees both `(A,B)` and `(B,A)`. A single-holding or
 * empty portfolio has no pairs to compute — `COMPUTED` with an empty list,
 * never `INSUFFICIENT_DATA` (there's nothing wrong, just nothing to pair).
 */
export function computePortfolioCorrelation(holdings: HoldingPriceSeries[]): PortfolioCorrelationResult {
  const normalized = holdings
    .map((h) => ({ ...h, symbol: h.symbol.toUpperCase() }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));

  const pairs: CorrelationPair[] = [];
  for (let i = 0; i < normalized.length; i += 1) {
    for (let j = i + 1; j < normalized.length; j += 1) {
      const pair = correlateOne(normalized[i], normalized[j]);
      if (pair) pairs.push(pair);
    }
  }

  const totalPossiblePairs = (normalized.length * (normalized.length - 1)) / 2;
  const status: PortfolioCorrelationResult["status"] =
    totalPossiblePairs > 0 && pairs.length === 0 ? "INSUFFICIENT_DATA" : "COMPUTED";

  return {
    status,
    pairs,
    hiddenOverlapPairs: pairs.filter((p) => Math.abs(p.correlation) >= HIDDEN_OVERLAP_THRESHOLD),
  };
}
