import {
  computeVolatilityStats,
  finalizeSignal,
  signalId,
} from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal, SignalStrength } from "@/features/intelligence-engine/types";

export type VolatilityBand = "NORMAL" | "ELEVATED" | "HIGH";

function bandFromPercentile(percentile: number): VolatilityBand {
  if (percentile > 90) return "HIGH";
  if (percentile >= 75) return "ELEVATED";
  return "NORMAL";
}

/**
 * Section 22 — the main new deterministic calculation this V1 introduces.
 * Real 5-year daily closes (`getHistoricalPricesForSymbol()`, already
 * fetched once per holding in `fact-builder.ts`) -> daily returns -> a
 * rolling 20-day annualized volatility series -> this asset's own
 * historical percentile rank for its *current* volatility (see
 * `computeVolatilityStats()` in `evaluators/shared.ts` for the exact
 * method). NORMAL readings are intentionally not emitted as signals at all —
 * "this asset is behaving normally" isn't a story. Any holding with fewer
 * than the required observations produces no signal, never a faked number.
 */
export function evaluateHistoricalVolatility(facts: IntelligenceFacts): IntelligenceSignal[] {
  const signals: IntelligenceSignal[] = [];

  for (const holding of facts.holdings) {
    const stats = computeVolatilityStats(holding.historicalPrices);
    if (!stats) continue;

    const band = bandFromPercentile(stats.historicalPercentile);
    if (band === "NORMAL") continue;

    const strength: SignalStrength =
      stats.historicalPercentile >= 95 ? "VERY_STRONG" : band === "HIGH" ? "STRONG" : "MODERATE";

    signals.push(
      finalizeSignal({
        id: signalId("historical-volatility", holding.symbol),
        evaluator: "historical-volatility",
        entity: { type: "holding", symbol: holding.symbol, label: holding.symbol },
        direction: "negative",
        strength,
        confidence: 80,
        personalImpact: clamp(holding.weightPercent),
        novelty: BASELINE_STATE_NOVELTY,
        headline: `${holding.symbol} volatility is ${band === "HIGH" ? "unusually high" : "elevated"} for this asset`,
        description: `${holding.symbol}'s current annualized volatility (${stats.annualizedVolatilityPercent.toFixed(1)}%) is in the ${stats.historicalPercentile.toFixed(0)}th percentile of its own historical range, based on ${stats.observationCount} rolling 20-day windows.`,
        evidence: [
          {
            metric: "Annualized volatility",
            value: stats.annualizedVolatilityPercent.toFixed(1),
            unit: "%",
            source: "getHistoricalPricesForSymbol() -> rolling std. dev.",
            timeframe: "trailing 20 trading days",
          },
          {
            metric: "Historical percentile (vs. this asset's own history)",
            value: stats.historicalPercentile.toFixed(0),
            unit: "percentile",
            source: "getHistoricalPricesForSymbol()",
            timeframe: `${stats.observationCount} observations`,
          },
        ],
      }),
    );
  }

  return signals;
}
