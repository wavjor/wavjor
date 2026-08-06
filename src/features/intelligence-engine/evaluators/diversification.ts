import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type {
  IntelligenceSignal,
  SignalDirection,
  SignalStrength,
} from "@/features/intelligence-engine/types";

export type DiversificationBand = "STRONG" | "HEALTHY" | "LIMITED" | "CONCENTRATED";

function bandFromIndex(index: number): DiversificationBand {
  if (index >= 80) return "STRONG";
  if (index >= 60) return "HEALTHY";
  if (index >= 40) return "LIMITED";
  return "CONCENTRATED";
}

/**
 * Section 17 — reuses `(1 - HHI) * 100` exactly as already computed in
 * `computePortfolioMetrics().diversificationIndex`. Descriptive only, never
 * framed as a forecast (no "will"/"could improve" language).
 */
export function evaluateDiversification(facts: IntelligenceFacts): IntelligenceSignal[] {
  if (!facts.hasPortfolio) return [];

  const index = facts.portfolioIntelligence.diversificationIndex;
  const band = bandFromIndex(index);
  const direction: SignalDirection =
    band === "CONCENTRATED" ? "negative" : band === "LIMITED" ? "neutral" : "positive";
  const strength: SignalStrength =
    band === "CONCENTRATED"
      ? "STRONG"
      : band === "LIMITED"
        ? "MODERATE"
        : band === "STRONG"
          ? "STRONG"
          : "MODERATE";
  const personalImpact =
    band === "CONCENTRATED" ? clamp(100 - index + 10) : band === "LIMITED" ? 45 : 30;

  const label =
    band === "STRONG"
      ? "well diversified"
      : band === "HEALTHY"
        ? "reasonably diversified"
        : band === "LIMITED"
          ? "diversification is limited"
          : "concentrated";

  return [
    finalizeSignal({
      id: signalId("diversification", "portfolio"),
      evaluator: "diversification",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      direction,
      strength,
      confidence: 90,
      personalImpact,
      novelty: BASELINE_STATE_NOVELTY,
      headline: `Your portfolio is ${label}`,
      description: `Diversification index is ${index}/100 — ${band === "CONCENTRATED" ? "a small number of positions or categories currently dominate your portfolio" : band === "LIMITED" ? "there is room to spread exposure further" : "no single position or category dominates your portfolio"}.`,
      evidence: [
        {
          metric: "Diversification index",
          value: `${index}/100`,
          unit: null,
          source: "computePortfolioMetrics(): (1 - HHI) * 100",
          timeframe: "current",
        },
      ],
    }),
  ];
}
