import { ASSET_CATEGORY_LABEL, mockAssets } from "@/lib/mock-assets-data";
import type { RiskLevel } from "@/lib/mock-dashboard-data";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
// Type-only: `market-data.ts` is `server-only`-guarded, but a type import is
// fully erased at compile time (no runtime binding), so it never pulls the
// guard into this shared lib's client bundle — same discipline
// `intelligence-surface.tsx` already uses for a server-only type import.
import type { MarketQuote } from "@/lib/market-data";

export type AllocationBreakdown = {
  label: string;
  percent: number;
  value: number;
};

export type PortfolioHealthLevel = "Excellent" | "Good" | "Fair" | "Needs attention";

export type PortfolioMetrics = {
  totalBalance: number;
  totalCostBasis: number;
  totalPnlValue: number;
  totalPnlPercent: number;
  allocation: AllocationBreakdown[];
  healthScore: number;
  healthLevel: PortfolioHealthLevel;
  /** Raw (1-HHI)*100 — unlike healthScore this has no 40-point floor, so it swings further for very concentrated portfolios. */
  diversificationIndex: number;
  riskRating: RiskLevel;
};

function healthLevelFromScore(score: number): PortfolioHealthLevel {
  if (score >= 85) return "Excellent";
  if (score >= 70) return "Good";
  if (score >= 50) return "Fair";
  return "Needs attention";
}

function riskRatingFromDiversification(diversificationIndex: number): RiskLevel {
  if (diversificationIndex >= 70) return "low";
  if (diversificationIndex >= 45) return "moderate";
  return "elevated";
}

export type RiskPresentationTier = "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";

/** Below this `diversificationIndex`, the existing "elevated" `riskRating` band presents as VERY_HIGH rather than HIGH. */
const VERY_HIGH_RISK_DIVERSIFICATION_CEILING = 25;

/**
 * A presentation-only refinement of the canonical `riskRating` — never a
 * second/contradictory risk source. `riskRating` remains the single value
 * every other consumer (`personal-intelligence`, `ai-analysis`) reads; this
 * function only splits its own "elevated" band into two display tiers using
 * the exact same `diversificationIndex` that already produced that rating,
 * so a portfolio can never be "elevated" here and something else there.
 * Deliberately does NOT reach into `concentration`/`single-position-risk`
 * evaluator bands (a different formula over different evidence) to avoid
 * building a second, independently-thresholded risk model that could
 * disagree with `riskRating`.
 */
export function riskPresentationTier(
  riskRating: RiskLevel,
  diversificationIndex: number,
): RiskPresentationTier {
  if (riskRating === "low") return "LOW";
  if (riskRating === "moderate") return "MODERATE";
  return diversificationIndex < VERY_HIGH_RISK_DIVERSIFICATION_CEILING ? "VERY_HIGH" : "HIGH";
}

/**
 * Extracted so any caller needing a single holding's USD value (not just
 * `computePortfolioMetrics`'s own aggregate output) can convert consistently
 * with it instead of re-deriving the same conversion inline — see
 * `features/personal-intelligence/service.ts`.
 */
export function convertHoldingValueToUsd(
  holding: PortfolioHolding,
  nativeValue: number,
  exchangeRates: Record<string, number> = {},
): number {
  if (holding.currency === "USD") return nativeValue;
  const rate = exchangeRates[holding.currency];
  return rate ? nativeValue / rate : nativeValue;
}

/**
 * Derives every top-level portfolio number from the live holdings list —
 * nothing here is stored state, it's recomputed on every render from
 * `usePortfolioStore`'s `holdings` (+ a static cash baseline, since cash
 * isn't a tradable holding with shares/price). The health score is a
 * deterministic Herfindahl-Hirschman-style concentration measure: perfectly
 * even allocation across categories scores near 100, a single dominant
 * position pulls it toward 40.
 *
 * `exchangeRates` (units of that currency per 1 USD, e.g. `{ TRY: 34.5 }`)
 * converts non-USD holdings to USD before summing into totals/allocation —
 * a holding's own `currentPrice`/`avgPrice`/`totalValue` stay in their
 * native currency always (see `PortfolioHolding.currency`); only this
 * function's aggregate output is USD. Defaults to `{}` (no conversion, i.e.
 * treats every currency as 1:1 with USD) for the handful of callers that
 * don't fetch a live rate — acceptable since only BIST holdings are
 * currently non-USD and most callers don't deal with those.
 */
export function computePortfolioMetrics(
  holdings: PortfolioHolding[],
  cashBalance: number,
  exchangeRates: Record<string, number> = {},
): PortfolioMetrics {
  function toUsd(holding: PortfolioHolding, nativeValue: number): number {
    return convertHoldingValueToUsd(holding, nativeValue, exchangeRates);
  }

  const holdingsValue = holdings.reduce(
    (sum, holding) => sum + toUsd(holding, holding.shares * holding.currentPrice),
    0,
  );
  const totalCostBasis = holdings.reduce(
    (sum, holding) => sum + toUsd(holding, holding.shares * holding.avgPrice),
    0,
  );
  const totalBalance = holdingsValue + cashBalance;
  const totalPnlValue = holdingsValue - totalCostBasis;
  const totalPnlPercent = totalCostBasis > 0 ? (totalPnlValue / totalCostBasis) * 100 : 0;

  const categoryTotals = new Map<string, number>();
  for (const holding of holdings) {
    const asset = mockAssets.find((item) => item.symbol === holding.symbol);
    const label = asset ? ASSET_CATEGORY_LABEL[asset.category] : "Other";
    const value = toUsd(holding, holding.shares * holding.currentPrice);
    categoryTotals.set(label, (categoryTotals.get(label) ?? 0) + value);
  }
  if (cashBalance > 0) {
    categoryTotals.set("Cash", (categoryTotals.get("Cash") ?? 0) + cashBalance);
  }

  const allocation: AllocationBreakdown[] = Array.from(categoryTotals.entries())
    .map(([label, value]) => ({
      label,
      value,
      percent: totalBalance > 0 ? (value / totalBalance) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value);

  const hhi = allocation.reduce((sum, slice) => sum + (slice.percent / 100) ** 2, 0);
  const healthScore = Math.round(Math.min(100, Math.max(0, 40 + (1 - hhi) * 60)));
  const diversificationIndex = Math.round(Math.min(100, Math.max(0, (1 - hhi) * 100)));

  return {
    totalBalance,
    totalCostBasis,
    totalPnlValue,
    totalPnlPercent,
    allocation,
    healthScore,
    healthLevel: healthLevelFromScore(healthScore),
    diversificationIndex,
    riskRating: riskRatingFromDiversification(diversificationIndex),
  };
}

export type DailyChangeCoverage = "AVAILABLE" | "LIMITED" | "UNAVAILABLE";

export type PortfolioDailyChange = {
  status: DailyChangeCoverage;
  /** USD move today — `null` unless `status === "AVAILABLE"`. */
  changeValue: number | null;
  /** Of `totalBalance` — `null` unless `status === "AVAILABLE"`. */
  changePercent: number | null;
  /** Share of holdings VALUE (not `totalBalance`) for which a live quote was available — always present, even when `status` isn't `AVAILABLE`, so a caller can show "N% of holdings" style copy if desired. */
  coveredWeightPercent: number;
};

/**
 * A true intraday portfolio-level move — distinct from `totalPnlValue`/
 * `totalPnlPercent` above, which is unrealized P/L since purchase, not
 * today's move. Value-weights each holding's own `MarketQuote.changePercent`
 * by its USD portfolio weight; cash contributes $0 of today's change (it
 * doesn't move) but still counts toward `totalBalance`, so the resulting
 * percent answers "how much did my whole balance move today," not "how much
 * did my holdings move today."
 *
 * Never invents a number: only `AVAILABLE` (every holding has a live quote
 * with a finite `changePercent`) returns a figure. Any holding missing a
 * quote — not yet fetched, or dropped from a partial API response — makes
 * the whole result `LIMITED` rather than silently treating that holding as
 * flat (which would understate the real move). Zero holdings, a
 * non-positive `totalBalance`, or zero covered holdings all return
 * `UNAVAILABLE`. A caller should present `LIMITED`/`UNAVAILABLE` as an
 * honest "unavailable" state, never fall back to `totalPnlPercent` in its
 * place.
 */
export function computePortfolioDailyChange(
  holdings: PortfolioHolding[],
  quotes: Record<string, MarketQuote>,
  totalBalance: number,
  exchangeRates: Record<string, number> = {},
): PortfolioDailyChange {
  if (holdings.length === 0 || totalBalance <= 0) {
    return { status: "UNAVAILABLE", changeValue: null, changePercent: null, coveredWeightPercent: 0 };
  }

  let holdingsValue = 0;
  let coveredValue = 0;
  let changeValue = 0;

  for (const holding of holdings) {
    const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
    holdingsValue += usdValue;

    const quote = quotes[holding.symbol];
    if (!quote || !Number.isFinite(quote.changePercent)) continue;

    coveredValue += usdValue;
    changeValue += usdValue * (quote.changePercent / 100);
  }

  if (holdingsValue <= 0 || coveredValue <= 0) {
    return { status: "UNAVAILABLE", changeValue: null, changePercent: null, coveredWeightPercent: 0 };
  }

  const coveredWeightPercent = (coveredValue / holdingsValue) * 100;

  // Full coverage required for a real portfolio-level percent — a holding
  // missing from `quotes` contributes $0 to `changeValue` by construction
  // above, which is "unknown", not "flat"; anything less than full coverage
  // would silently understate the true move.
  if (coveredValue < holdingsValue) {
    return { status: "LIMITED", changeValue: null, changePercent: null, coveredWeightPercent };
  }

  return {
    status: "AVAILABLE",
    changeValue,
    changePercent: (changeValue / totalBalance) * 100,
    coveredWeightPercent,
  };
}

export type RiskExplanation = { text: string };

/** Matches `evaluators/single-position-risk.ts`'s own WATCH boundary — reused as a threshold here, not re-derived, so this sentence can never disagree with that evaluator about what counts as a notable single position. */
const SINGLE_POSITION_DRIVER_THRESHOLD_PERCENT = 20;
/** Matches `evaluators/concentration.ts`'s own MODERATE boundary. */
const CATEGORY_DRIVER_THRESHOLD_PERCENT = 25;

/**
 * A concise, real, evidence-backed reason for the current `riskRating` —
 * deterministic, computed directly from the same `holdings`/`metrics` that
 * already produce `riskRating` itself. Intentionally NOT a Brain/AI call:
 * the Dashboard's Portfolio Right Now surface must not add a second Brain
 * run just to source one sentence (the Brain already runs once per
 * Dashboard load elsewhere). Picks at most ONE concrete driver (the largest
 * single holding, else the largest non-cash category) rather than listing
 * every contributing factor, so the Dashboard never shows several
 * near-identical reasons for the same underlying concentration.
 */
export function deriveRiskExplanation(
  holdings: PortfolioHolding[],
  metrics: PortfolioMetrics,
  exchangeRates: Record<string, number> = {},
): RiskExplanation {
  if (metrics.riskRating === "low" || metrics.totalBalance <= 0) {
    return { text: "No single position or category currently dominates your portfolio." };
  }

  let largestHolding: { symbol: string; weightPercent: number } | null = null;
  for (const holding of holdings) {
    const usdValue = convertHoldingValueToUsd(holding, holding.totalValue, exchangeRates);
    const weightPercent = (usdValue / metrics.totalBalance) * 100;
    if (!largestHolding || weightPercent > largestHolding.weightPercent) {
      largestHolding = { symbol: holding.symbol, weightPercent };
    }
  }

  const largestCategory = metrics.allocation.find((slice) => slice.label !== "Cash") ?? null;

  let driver: string | null = null;
  if (largestHolding && largestHolding.weightPercent >= SINGLE_POSITION_DRIVER_THRESHOLD_PERCENT) {
    driver = `${largestHolding.symbol} alone makes up ${largestHolding.weightPercent.toFixed(1)}% of your portfolio`;
  } else if (largestCategory && largestCategory.percent >= CATEGORY_DRIVER_THRESHOLD_PERCENT) {
    driver = `${largestCategory.label} makes up ${largestCategory.percent.toFixed(1)}% of your portfolio`;
  }

  if (!driver) {
    return { text: `Diversification index is ${metrics.diversificationIndex}/100 across your holdings.` };
  }

  return metrics.riskRating === "elevated"
    ? { text: `${driver}, and diversification is limited across your holdings.` }
    : { text: `${driver}.` };
}

export type StressScenario = {
  id: string;
  label: string;
  impactValue: number;
  impactPercent: number;
};

/**
 * A genuine simulation, not hardcoded copy — each scenario's exposure is
 * summed live from the actual holdings in the given category/symbol, then
 * the hypothetical drop is applied against real totalBalance.
 */
export function computeStressScenarios(
  holdings: PortfolioHolding[],
  totalBalance: number,
): StressScenario[] {
  function categoryValue(category: string) {
    return holdings.reduce((sum, holding) => {
      const asset = mockAssets.find((item) => item.symbol === holding.symbol);
      return asset?.category === category ? sum + holding.shares * holding.currentPrice : sum;
    }, 0);
  }

  const btcHolding = holdings.find((holding) => holding.symbol === "BTC");
  const btcValue = btcHolding ? btcHolding.shares * btcHolding.currentPrice : 0;

  const scenarios = [
    { id: "btc-drop", label: "If BTC drops 15%", dropPercent: 15, exposureValue: btcValue },
    {
      id: "tech-pullback",
      label: "If tech sector pulls back 10%",
      dropPercent: 10,
      exposureValue: categoryValue("us-stock"),
    },
    {
      id: "crypto-pullback",
      label: "If crypto pulls back 20%",
      dropPercent: 20,
      exposureValue: categoryValue("crypto"),
    },
  ];

  return scenarios.map(({ id, label, dropPercent, exposureValue }) => {
    const impactValue = -(exposureValue * dropPercent) / 100;
    return {
      id,
      label,
      impactValue,
      impactPercent: totalBalance > 0 ? (impactValue / totalBalance) * 100 : 0,
    };
  });
}

/**
 * Genuinely computes a hypothetical holdings array — trims `relatedSymbol`
 * by `trimPercent`, reallocates the freed dollar value into SPY at SPY's
 * current mock price (weighted-averaging into an existing SPY position if
 * the user already holds one). Returns the *real* `holdings` unchanged if
 * the symbol isn't actually held or SPY isn't a recognized asset — callers
 * should treat an unchanged return as "nothing to simulate."
 */
export function computeSimulatedRebalance(
  holdings: PortfolioHolding[],
  relatedSymbol: string,
  trimPercent: number,
): PortfolioHolding[] {
  const target = mockAssets.find((asset) => asset.symbol === "SPY");
  const sourceIndex = holdings.findIndex((holding) => holding.symbol === relatedSymbol);
  if (!target || sourceIndex === -1) return holdings;

  const source = holdings[sourceIndex];
  const trimmedShares = source.shares * (trimPercent / 100);
  const freedValue = trimmedShares * source.currentPrice;
  const remainingShares = source.shares - trimmedShares;

  const next = [...holdings];
  next[sourceIndex] = {
    ...source,
    shares: remainingShares,
    totalValue: remainingShares * source.currentPrice,
    totalReturn: (source.currentPrice - source.avgPrice) * remainingShares,
  };

  const additionalShares = freedValue / target.price;
  const existingTargetIndex = next.findIndex((holding) => holding.symbol === target.symbol);

  if (existingTargetIndex >= 0) {
    const existingTarget = next[existingTargetIndex];
    const newShares = existingTarget.shares + additionalShares;
    const newAvgPrice =
      (existingTarget.avgPrice * existingTarget.shares + target.price * additionalShares) /
      newShares;
    next[existingTargetIndex] = {
      ...existingTarget,
      shares: newShares,
      avgPrice: newAvgPrice,
      totalValue: newShares * target.price,
      totalReturn: (target.price - newAvgPrice) * newShares,
      totalReturnPercent: newAvgPrice > 0 ? ((target.price - newAvgPrice) / newAvgPrice) * 100 : 0,
    };
  } else {
    next.push({
      symbol: target.symbol,
      name: target.name,
      shares: additionalShares,
      avgPrice: target.price,
      currentPrice: target.price,
      currency: target.currency,
      assetType: "equity",
      totalValue: freedValue,
      totalReturn: 0,
      totalReturnPercent: 0,
      costBasisEstimated: false,
    });
  }

  return next;
}
