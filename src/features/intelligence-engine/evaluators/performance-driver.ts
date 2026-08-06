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

/**
 * Section 16 — reuses `portfolioIntelligence.topContributors[0]`
 * (`computeMovers()`, already the real ranked-by-`totalReturn` list). This
 * is the largest **unrealized gain since purchase**, not "today's P/L" — no
 * intraday/daily-change data exists for a holding (DATA AUDIT, section D),
 * so the headline/description are worded accordingly rather than
 * mislabeled.
 */
export function evaluatePerformanceDriver(facts: IntelligenceFacts): IntelligenceSignal[] {
  const top = facts.portfolioIntelligence.topContributors[0];
  if (!top) return [];

  const magnitude = Math.abs(top.totalReturnPercent);
  if (magnitude < 1) return [];

  return [
    finalizeSignal({
      id: signalId("performance-driver", top.symbol),
      evaluator: "performance-driver",
      entity: { type: "holding", symbol: top.symbol, label: top.symbol },
      direction: "positive",
      strength: strengthFromMagnitude(magnitude),
      confidence: 90,
      personalImpact: clamp(top.weightPercent),
      novelty: BASELINE_STATE_NOVELTY,
      headline: `${top.symbol} is your largest performance driver`,
      description: `${top.symbol} is up ${top.totalReturnPercent.toFixed(1)}% since purchase, your largest unrealized gain, at ${top.weightPercent.toFixed(1)}% of your portfolio.`,
      evidence: [
        {
          metric: "Unrealized return (since purchase)",
          value: `${top.totalReturnPercent.toFixed(1)}%`,
          unit: "%",
          source: "getPortfolioIntelligence().topContributors",
          timeframe: "all-time",
        },
        {
          metric: "Portfolio weight",
          value: `${top.weightPercent.toFixed(1)}%`,
          unit: "%",
          source: "getPortfolioIntelligence().topContributors",
          timeframe: "current",
        },
      ],
    }),
  ];
}
