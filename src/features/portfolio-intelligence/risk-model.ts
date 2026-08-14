import type { RiskLevel } from "@/lib/mock-dashboard-data";
import type { PortfolioCorrelationResult } from "@/features/portfolio-intelligence/correlation";

/**
 * Portfolio Intelligence V1 — a deterministic, PRESENTATION-level portfolio
 * risk band composed from already-real components: existing weight
 * concentration (`diversificationIndex`/`riskRating` — untouched,
 * `portfolio-metrics.ts`'s own HHI-based measure), real correlation
 * (hidden overlap pairs), and the count of holdings already carrying an
 * active `historical-volatility` finding (read, never recomputed). NOT a
 * VaR/scientific figure — this app has no options-pricing-grade dataset to
 * honestly back one (8.6's own instruction: "do not create fake VaR/
 * scientific precision unless statistically justified").
 */

export type PortfolioRiskBand = "LOW" | "MODERATE" | "ELEVATED" | "HIGH";

export type PortfolioRiskModel = {
  band: PortfolioRiskBand;
  reasons: string[];
  concentrationRiskRating: RiskLevel;
  hiddenOverlapCount: number;
  volatileHoldingCount: number;
};

const RATING_RANK: Record<RiskLevel, number> = { low: 0, moderate: 1, elevated: 2 };

export function computePortfolioRiskModel(params: {
  concentrationRiskRating: RiskLevel;
  correlation: PortfolioCorrelationResult;
  volatileHoldingCount: number;
  holdingCount: number;
}): PortfolioRiskModel {
  const reasons: string[] = [`risk:concentration-rating-${params.concentrationRiskRating}`];
  let score = RATING_RANK[params.concentrationRiskRating];

  const hiddenOverlapCount = params.correlation.hiddenOverlapPairs.length;
  if (hiddenOverlapCount > 0) {
    score += 1;
    reasons.push(`risk:hidden-overlap-pairs=${hiddenOverlapCount}`);
  }

  if (params.holdingCount > 0) {
    const volatileShare = params.volatileHoldingCount / params.holdingCount;
    if (volatileShare >= 0.5) {
      score += 1;
      reasons.push(`risk:volatile-holdings-share=${Math.round(volatileShare * 100)}pct`);
    } else if (params.volatileHoldingCount > 0) {
      reasons.push(`risk:some-volatile-holdings=${params.volatileHoldingCount}`);
    }
  }

  const band: PortfolioRiskBand = score >= 4 ? "HIGH" : score >= 3 ? "ELEVATED" : score >= 1 ? "MODERATE" : "LOW";

  return {
    band,
    reasons,
    concentrationRiskRating: params.concentrationRiskRating,
    hiddenOverlapCount,
    volatileHoldingCount: params.volatileHoldingCount,
  };
}
