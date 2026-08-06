import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import { BASELINE_STATE_NOVELTY } from "@/features/intelligence-engine/novelty";
import { clamp } from "@/features/intelligence-engine/scoring";
import { formatCurrency, formatPercent } from "@/lib/utils";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal, SignalStrength } from "@/features/intelligence-engine/types";

function strengthFromMagnitude(magnitude: number): SignalStrength {
  if (magnitude >= 10) return "VERY_STRONG";
  if (magnitude >= 5) return "STRONG";
  if (magnitude >= 1.5) return "MODERATE";
  return "WEAK";
}

/**
 * Section 18 — reuses `computeStressScenarios()` verbatim (`facts.stressScenarios`,
 * computed once in `fact-builder.ts`), never a second simulation. Every
 * scenario is a hypothetical by construction (`computeStressScenarios` only
 * models a downside drop) — wording stays "estimated"/"under this scenario",
 * never a prediction.
 */
export function evaluateStressExposure(facts: IntelligenceFacts): IntelligenceSignal[] {
  const signals: IntelligenceSignal[] = [];

  for (const scenario of facts.stressScenarios) {
    const magnitude = Math.abs(scenario.impactPercent);
    if (magnitude < 0.5) continue;

    signals.push(
      finalizeSignal({
        id: signalId("stress-exposure", scenario.id),
        evaluator: "stress-exposure",
        entity: { type: "portfolio", symbol: null, label: scenario.label },
        direction: "negative",
        strength: strengthFromMagnitude(magnitude),
        confidence: 85,
        personalImpact: clamp(magnitude * 5),
        novelty: BASELINE_STATE_NOVELTY,
        headline: `Scenario to consider: ${scenario.label.replace(/^If /i, "")}`,
        description: `${scenario.label}, your portfolio's estimated impact would be ${formatCurrency(scenario.impactValue)} (${formatPercent(scenario.impactPercent)}). This is a hypothetical scenario, not a prediction.`,
        evidence: [
          {
            metric: "Estimated scenario impact",
            value: `${formatCurrency(scenario.impactValue)} (${formatPercent(scenario.impactPercent)})`,
            unit: null,
            source: "computeStressScenarios()",
            timeframe: "hypothetical",
          },
        ],
      }),
    );
  }

  return signals;
}
