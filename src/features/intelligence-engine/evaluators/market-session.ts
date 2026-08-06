import { finalizeSignal, signalId } from "@/features/intelligence-engine/evaluators/shared";
import type { IntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";

/**
 * Section 21 — reuses `isUsMarketSessionOpen()`. Deliberately low
 * `personalImpact`/`strength` so this never outranks a real risk/opportunity
 * signal in the Priority Engine — it's context, not a story on its own
 * (section 21: "should be treated as context rather than a high-priority
 * intelligence story").
 */
export function evaluateMarketSession(facts: IntelligenceFacts): IntelligenceSignal[] {
  const state = facts.marketSessionOpen ? "OPEN" : "CLOSED";

  return [
    finalizeSignal({
      id: signalId("market-session", "us"),
      evaluator: "market-session",
      entity: { type: "session", symbol: null, label: "US market session" },
      direction: "neutral",
      strength: "WEAK",
      confidence: 95,
      personalImpact: 10,
      novelty: 50,
      headline: `US market is ${state === "OPEN" ? "open" : "closed"}`,
      description:
        state === "OPEN"
          ? "US markets are in their regular trading session."
          : "US markets are currently closed.",
      evidence: [
        {
          metric: "Session state",
          value: state,
          unit: null,
          source: "isUsMarketSessionOpen()",
          timeframe: "now",
        },
      ],
    }),
  ];
}
