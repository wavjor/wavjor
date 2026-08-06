import {
  buildConflictFinding,
  sameOrOverlappingEntity,
} from "@/features/intelligence-engine/brain/shared";
import type { EvaluatorId, IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { ConflictFinding } from "@/features/intelligence-engine/brain/types";

const POSITIVE_EVALUATORS: EvaluatorId[] = ["performance-driver", "emerging-opportunity"];
const RISK_EVALUATORS: EvaluatorId[] = [
  "concentration",
  "single-position-risk",
  "historical-volatility",
  "stress-exposure",
];

/** Bounds worst-case pairing count for a pathological input; kept small since only the strongest conflicts matter. */
const MAX_PER_RULE = 3;

/**
 * "Positive performance driver + high concentration/risk on the same real
 * exposure" — e.g. your top contributor is also your biggest concentration
 * risk. Never decides which side "wins"; `buildConflictFinding()`'s summary
 * always states both.
 */
export function detectPerformanceVsRiskConflicts(signals: IntelligenceSignal[]): ConflictFinding[] {
  const positive = signals.filter(
    (signal) => signal.direction === "positive" && POSITIVE_EVALUATORS.includes(signal.evaluator),
  );
  const risky = signals.filter(
    (signal) => signal.direction === "negative" && RISK_EVALUATORS.includes(signal.evaluator),
  );
  if (positive.length === 0 || risky.length === 0) return [];

  const findings: ConflictFinding[] = [];
  for (const performer of positive) {
    for (const risk of risky) {
      if (!sameOrOverlappingEntity(performer.entity, risk.entity)) continue;
      findings.push(
        buildConflictFinding({
          conflictKind: "performance-vs-risk",
          a: performer,
          b: risk,
          entity: performer.entity,
          headline: `${performer.entity.symbol ?? performer.entity.label}: strong performance, but also a real risk factor`,
          summary: `${performer.description} At the same time, ${risk.description}`,
        }),
      );
    }
  }

  return findings.sort((a, b) => b.severity - a.severity).slice(0, MAX_PER_RULE);
}
