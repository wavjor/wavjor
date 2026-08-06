import { buildConflictFinding } from "@/features/intelligence-engine/brain/shared";
import type { EvaluatorId, IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { ConflictFinding } from "@/features/intelligence-engine/brain/types";

const PERSONAL_EVALUATORS: EvaluatorId[] = [
  "performance-driver",
  "performance-drag",
  "portfolio-health",
];
const MAX_PAIRS = 3;

/**
 * "Market environment is positive while personal performance/health is
 * negative" (or the reverse) — a portfolio-level tension, not
 * symbol-specific, matching the accepted architecture's own example
 * ("bullish market, but personal portfolio weakening"). Both signals must
 * have a real, non-neutral direction, and those directions must actually
 * disagree.
 */
export function detectMarketVsPersonalConflicts(signals: IntelligenceSignal[]): ConflictFinding[] {
  const market = signals.filter(
    (signal) => signal.evaluator === "market-environment" && signal.direction !== "neutral",
  );
  const personal = signals.filter(
    (signal) => PERSONAL_EVALUATORS.includes(signal.evaluator) && signal.direction !== "neutral",
  );
  if (market.length === 0 || personal.length === 0) return [];

  const findings: ConflictFinding[] = [];
  for (const marketSignal of market) {
    for (const personalSignal of personal) {
      if (marketSignal.direction === personalSignal.direction) continue;
      findings.push(
        buildConflictFinding({
          conflictKind: "market-vs-personal",
          a: marketSignal,
          b: personalSignal,
          entity: personalSignal.entity,
          headline: `The broader market and your own portfolio are moving in different directions`,
          summary: `${marketSignal.description} Meanwhile, for you specifically: ${personalSignal.description}`,
        }),
      );
    }
  }

  return findings.sort((a, b) => b.severity - a.severity).slice(0, MAX_PAIRS);
}
