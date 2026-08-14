import type { PortfolioCorrelationResult } from "@/features/portfolio-intelligence/correlation";

/**
 * Portfolio Intelligence V1 — per-holding contribution to concentration and
 * risk exposure. Value/P&L contribution already exists (`PortfolioIntelligence.topContributors`/
 * `topDetractors`) and is deliberately NOT duplicated here — this module
 * only adds the two dimensions that didn't exist yet. Fully transparent:
 * `concentrationContributionPercent` is literally the holding's own
 * `weightPercent` (a portfolio's total concentration IS the sum/distribution
 * of its weights — no separate formula to hide), and `riskContributors`
 * lists only real, named reasons, never a synthesized score with no
 * explanation behind it.
 */

export type PositionContribution = {
  symbol: string;
  /** Same number as the holding's own portfolio weight — concentration contribution has no separate formula from weight (see module doc comment). */
  concentrationContributionPercent: number;
  /** Real, named reasons this position adds to portfolio-level risk — empty when none apply, never a fabricated non-zero score. */
  riskContributors: string[];
};

export function computePositionContributions(params: {
  holdings: { symbol: string; weightPercent: number }[];
  correlation: PortfolioCorrelationResult;
  volatileSymbols: Set<string>;
  concentrationGuardSymbols: Set<string>;
}): PositionContribution[] {
  const { holdings, correlation, volatileSymbols, concentrationGuardSymbols } = params;

  return holdings
    .map((holding) => {
      const symbol = holding.symbol.toUpperCase();
      const riskContributors: string[] = [];

      if (concentrationGuardSymbols.has(symbol)) {
        riskContributors.push("high-portfolio-weight");
      }
      if (volatileSymbols.has(symbol)) {
        riskContributors.push("elevated-volatility");
      }
      const overlapPartners = correlation.hiddenOverlapPairs
        .filter((pair) => pair.symbolA === symbol || pair.symbolB === symbol)
        .map((pair) => (pair.symbolA === symbol ? pair.symbolB : pair.symbolA));
      if (overlapPartners.length > 0) {
        riskContributors.push(`correlated-with:${overlapPartners.sort().join(",")}`);
      }

      return {
        symbol,
        concentrationContributionPercent: Math.round(holding.weightPercent * 100) / 100,
        riskContributors,
      };
    })
    .sort((a, b) => b.concentrationContributionPercent - a.concentrationContributionPercent);
}
