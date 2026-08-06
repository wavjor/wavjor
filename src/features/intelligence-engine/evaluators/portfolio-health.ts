import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type {
  IntelligenceSignal,
  SignalDirection,
  SignalStrength,
} from "@/features/intelligence-engine/types";

export type PortfolioHealthState = "HEALTHY" | "WATCH" | "AT_RISK";

function stateFromScore(score: number): PortfolioHealthState {
  if (score >= 70) return "HEALTHY";
  if (score >= 50) return "WATCH";
  return "AT_RISK";
}

/**
 * Section 13 — reuses `computePortfolioMetrics()`'s output (via
 * `facts.metrics`/`facts.portfolioIntelligence`, already computed once in
 * `fact-builder.ts`) end to end. No parallel health algorithm.
 */
export function evaluatePortfolioHealth(facts: IntelligenceFacts): IntelligenceSignal[] {
  if (!facts.hasPortfolio) return [];

  const { healthScore, diversificationIndex, riskRating } = facts.portfolioIntelligence;
  const state = stateFromScore(healthScore);

  const direction: SignalDirection =
    state === "HEALTHY" ? "positive" : state === "WATCH" ? "neutral" : "negative";
  const strength: SignalStrength =
    state === "AT_RISK"
      ? healthScore < 35
        ? "VERY_STRONG"
        : "STRONG"
      : state === "WATCH"
        ? "MODERATE"
        : healthScore >= 85
          ? "STRONG"
          : "MODERATE";
  const personalImpact = state === "AT_RISK" ? 90 : state === "WATCH" ? 65 : 40;

  const headline =
    state === "AT_RISK"
      ? "Portfolio health needs attention"
      : state === "WATCH"
        ? "Portfolio health is fair"
        : "Portfolio health is strong";

  const description = `Your portfolio health score is ${healthScore}/100 (${riskRating} concentration risk, diversification index ${diversificationIndex}/100).`;

  return [
    finalizeSignal({
      id: signalId("portfolio-health", "portfolio"),
      evaluator: "portfolio-health",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      direction,
      strength,
      confidence: 90,
      personalImpact,
      novelty: BASELINE_STATE_NOVELTY,
      headline,
      description,
      evidence: [
        {
          metric: "Health score",
          value: `${healthScore}/100`,
          unit: null,
          source: "computePortfolioMetrics()",
          timeframe: "current",
        },
        {
          metric: "Diversification index",
          value: `${diversificationIndex}/100`,
          unit: null,
          source: "computePortfolioMetrics()",
          timeframe: "current",
        },
        {
          metric: "Risk rating",
          value: riskRating,
          unit: null,
          source: "computePortfolioMetrics()",
          timeframe: "current",
        },
      ],
    }),
  ];
}
