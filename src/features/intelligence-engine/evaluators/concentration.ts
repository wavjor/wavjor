import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type {
  IntelligenceSignal,
  SignalDirection,
  SignalStrength,
} from "@/features/intelligence-engine/types";

export type ConcentrationBand = "LOW" | "MODERATE" | "HIGH" | "VERY_HIGH";

function bandFromPercent(percent: number): ConcentrationBand {
  if (percent > 60) return "VERY_HIGH";
  if (percent >= 40) return "HIGH";
  if (percent >= 25) return "MODERATE";
  return "LOW";
}

/**
 * Section 14 — reuses `portfolioIntelligence.concentration`
 * (`computeConcentration()`, already filtered to categories >= 25% by that
 * function, so a genuinely LOW category never reaches this evaluator at
 * all). Presents section 14's own finer LOW/MODERATE/HIGH/VERY_HIGH bands on
 * top of that real percent — no new threshold math on the underlying number,
 * just a different label granularity. Never claims a trend ("increasing") —
 * no historical allocation data exists (DATA AUDIT, section D).
 */
export function evaluateConcentration(facts: IntelligenceFacts): IntelligenceSignal[] {
  if (!facts.hasPortfolio) return [];

  return facts.portfolioIntelligence.concentration.map((insight) => {
    const band = bandFromPercent(insight.percent);
    const direction: SignalDirection = band === "MODERATE" ? "neutral" : "negative";
    const strength: SignalStrength =
      band === "VERY_HIGH" ? "VERY_STRONG" : band === "HIGH" ? "STRONG" : "MODERATE";

    return finalizeSignal({
      id: signalId("concentration", insight.label),
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: insight.label },
      direction,
      strength,
      confidence: 90,
      personalImpact: clamp(insight.percent),
      novelty: BASELINE_STATE_NOVELTY,
      headline: `${insight.label} concentration is ${band === "VERY_HIGH" ? "very high" : band.toLowerCase()}`,
      description: `${insight.label} represents ${insight.percent.toFixed(1)}% of your portfolio right now.`,
      evidence: [
        {
          metric: "Category allocation",
          value: `${insight.percent.toFixed(1)}%`,
          unit: "%",
          source: "computePortfolioMetrics().allocation",
          timeframe: "current",
        },
      ],
    });
  });
}
