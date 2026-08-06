import {
  computeVolatilityStats,
  finalizeSignal,
  signalId,
} from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type {
  SignalEvidence,
  IntelligenceSignal,
  SignalStrength,
} from "@/features/intelligence-engine/types";

export type SinglePositionBand = "WATCH" | "HIGH" | "VERY_HIGH";

function bandFromPercent(percent: number): SinglePositionBand | null {
  if (percent > 40) return "VERY_HIGH";
  if (percent >= 30) return "HIGH";
  if (percent >= 20) return "WATCH";
  return null;
}

/**
 * Section 15 — respects the existing `SINGLE_HOLDING_RISK_THRESHOLD` (30%,
 * `personal-intelligence/service.ts`) as the HIGH boundary rather than
 * inventing a conflicting number; only adds section 15's WATCH (20-30%) tier
 * below it. Volatility (`computeVolatilityStats`, real 5yr price history) is
 * attached only as *supporting* evidence when available — never required,
 * never a second risk calculation that could disagree with
 * `computePortfolioMetrics()`'s own concentration math.
 */
export function evaluateSinglePositionRisk(facts: IntelligenceFacts): IntelligenceSignal[] {
  const signals: IntelligenceSignal[] = [];

  for (const holding of facts.holdings) {
    const band = bandFromPercent(holding.weightPercent);
    if (!band) continue;

    const strength: SignalStrength =
      band === "VERY_HIGH" ? "VERY_STRONG" : band === "HIGH" ? "STRONG" : "MODERATE";

    const evidence: SignalEvidence[] = [
      {
        metric: "Portfolio weight",
        value: `${holding.weightPercent.toFixed(1)}%`,
        unit: "%",
        source: "convertHoldingValueToUsd() / computePortfolioMetrics().totalBalance",
        timeframe: "current",
      },
    ];

    const volatility = computeVolatilityStats(holding.historicalPrices);
    if (volatility) {
      evidence.push({
        metric: "Annualized volatility (supporting)",
        value: volatility.annualizedVolatilityPercent.toFixed(1),
        unit: "%",
        source: "getHistoricalPricesForSymbol() -> rolling std. dev.",
        timeframe: `${volatility.observationCount} rolling 20-day windows`,
      });
    }

    signals.push(
      finalizeSignal({
        id: signalId("single-position-risk", holding.symbol),
        evaluator: "single-position-risk",
        entity: { type: "holding", symbol: holding.symbol, label: holding.symbol },
        direction: "negative",
        strength,
        confidence: 90,
        personalImpact: clamp(holding.weightPercent),
        novelty: BASELINE_STATE_NOVELTY,
        headline: `${holding.symbol} is a ${band === "WATCH" ? "notable" : band === "HIGH" ? "large" : "dominant"} share of your portfolio`,
        description: `${holding.symbol} alone makes up ${holding.weightPercent.toFixed(1)}% of your portfolio — a move in this single position has an outsized effect on your total balance.`,
        evidence,
      }),
    );
  }

  return signals;
}
