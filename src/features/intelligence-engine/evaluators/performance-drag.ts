import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal, SignalStrength } from "@/features/intelligence-engine/types";

function strengthFromMagnitude(magnitude: number): SignalStrength {
  if (magnitude >= 20) return "VERY_STRONG";
  if (magnitude >= 10) return "STRONG";
  if (magnitude >= 3) return "MODERATE";
  return "WEAK";
}

/** Section 16 — the mirror of `performance-driver.ts`, `topDetractors[0]`. Same all-time-not-daily wording discipline. */
export function evaluatePerformanceDrag(facts: IntelligenceFacts): IntelligenceSignal[] {
  const top = facts.portfolioIntelligence.topDetractors[0];
  if (!top) return [];

  const magnitude = Math.abs(top.totalReturnPercent);
  if (magnitude < 1) return [];

  return [
    finalizeSignal({
      id: signalId("performance-drag", top.symbol),
      evaluator: "performance-drag",
      entity: { type: "holding", symbol: top.symbol, label: top.symbol },
      direction: "negative",
      strength: strengthFromMagnitude(magnitude),
      confidence: 90,
      personalImpact: clamp(top.weightPercent),
      novelty: BASELINE_STATE_NOVELTY,
      headline: `${top.symbol} is your largest performance drag`,
      description: `${top.symbol} is down ${Math.abs(top.totalReturnPercent).toFixed(1)}% since purchase, your largest unrealized loss, at ${top.weightPercent.toFixed(1)}% of your portfolio.`,
      evidence: [
        {
          metric: "Unrealized return (since purchase)",
          value: `${top.totalReturnPercent.toFixed(1)}%`,
          unit: "%",
          source: "getPortfolioIntelligence().topDetractors",
          timeframe: "all-time",
        },
        {
          metric: "Portfolio weight",
          value: `${top.weightPercent.toFixed(1)}%`,
          unit: "%",
          source: "getPortfolioIntelligence().topDetractors",
          timeframe: "current",
        },
      ],
    }),
  ];
}
