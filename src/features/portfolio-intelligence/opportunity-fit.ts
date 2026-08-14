import { HIDDEN_OVERLAP_THRESHOLD, type HoldingPriceSeries } from "@/features/portfolio-intelligence/correlation";
import { computePortfolioCorrelation } from "@/features/portfolio-intelligence/correlation";

/**
 * Portfolio Intelligence V1 — the third, distinct fit dimension the
 * roadmap asks for: OBJECTIVE_QUALITY (`decision-guidance`'s
 * `SetupQualityBand` — untouched) and PERSONAL_RISK_FIT
 * (`personal-relevance`'s `RiskAlignment` — untouched) already exist.
 * `PortfolioFitAssessment` is the missing third: "a great opportunity can
 * still be a bad portfolio addition if exposure overlap is excessive" —
 * and it NEVER touches the other two (a candidate's objective Setup
 * Quality score is never modified by this module).
 */

export type PortfolioFitStatus = "GOOD_FIT" | "INCREASES_CONCENTRATION" | "HIGHLY_CORRELATED_WITH_HOLDINGS" | "UNKNOWN";

export type PortfolioFitAssessment = {
  status: PortfolioFitStatus;
  correlatedHoldings: string[];
  reasons: string[];
};

export function assessOpportunityPortfolioFit(params: {
  candidate: HoldingPriceSeries;
  existingHoldings: HoldingPriceSeries[];
  isConcentrationActive: boolean;
}): PortfolioFitAssessment {
  const { candidate, existingHoldings, isConcentrationActive } = params;

  if (isConcentrationActive) {
    return {
      status: "INCREASES_CONCENTRATION",
      correlatedHoldings: [],
      reasons: ["fit:portfolio-already-concentrated"],
    };
  }

  if (existingHoldings.length === 0) {
    return { status: "GOOD_FIT", correlatedHoldings: [], reasons: ["fit:no-existing-holdings-to-compare"] };
  }

  const result = computePortfolioCorrelation([candidate, ...existingHoldings]);
  if (result.status === "INSUFFICIENT_DATA") {
    return { status: "UNKNOWN", correlatedHoldings: [], reasons: ["fit:insufficient-price-history"] };
  }

  const candidateSymbol = candidate.symbol.toUpperCase();
  const correlatedWith = result.pairs
    .filter(
      (pair) =>
        (pair.symbolA === candidateSymbol || pair.symbolB === candidateSymbol) &&
        Math.abs(pair.correlation) >= HIDDEN_OVERLAP_THRESHOLD,
    )
    .map((pair) => (pair.symbolA === candidateSymbol ? pair.symbolB : pair.symbolA))
    .sort();

  if (correlatedWith.length > 0) {
    return {
      status: "HIGHLY_CORRELATED_WITH_HOLDINGS",
      correlatedHoldings: correlatedWith,
      reasons: [`fit:correlated-with=${correlatedWith.join(",")}`],
    };
  }

  return { status: "GOOD_FIT", correlatedHoldings: [], reasons: ["fit:no-excessive-overlap-detected"] };
}
