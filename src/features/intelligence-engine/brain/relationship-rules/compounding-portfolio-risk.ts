import { buildCompoundFinding } from "@/features/intelligence-engine/brain/shared";
import type { EvaluatorId, IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { CompoundFinding } from "@/features/intelligence-engine/brain/types";

export const COMPOUNDING_RISK_RULE_EVALUATORS: EvaluatorId[] = [
  "diversification",
  "concentration",
  "stress-exposure",
  "single-position-risk",
];

/** A compound finding needs signals from at least this many distinct evaluators — one evaluator alone (e.g. two Stress Exposure scenarios) is not "compounding", it's just two facts from the same source. */
const MIN_DISTINCT_EVALUATORS = 2;
/** Bounds worst-case evidence size on a single compound finding. */
const MAX_CONSTITUENTS = 4;

/**
 * Detects when >=2 *independent* portfolio-wide evaluators simultaneously
 * point negative — e.g. limited diversification + high concentration +
 * meaningful stress exposure. Each evaluator already computed its own
 * signal for real, already-real reasons; this rule only recognizes that
 * they're describing the same underlying compounding risk, never
 * re-deriving any of them.
 */
export function detectCompoundingPortfolioRisk(signals: IntelligenceSignal[]): CompoundFinding[] {
  const negative = signals.filter(
    (signal) =>
      signal.direction === "negative" &&
      COMPOUNDING_RISK_RULE_EVALUATORS.includes(signal.evaluator),
  );

  const distinctEvaluators = new Set(negative.map((signal) => signal.evaluator));
  if (distinctEvaluators.size < MIN_DISTINCT_EVALUATORS) return [];

  const constituents = negative.sort((a, b) => b.priority - a.priority).slice(0, MAX_CONSTITUENTS);

  const labels = constituents.map((signal) => signal.headline).join("; ");

  return [
    buildCompoundFinding({
      relationshipKind: "compounding-portfolio-risk",
      constituents,
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      headline: "Multiple portfolio risk factors are compounding",
      summary: `${constituents.length} independent findings are pointing the same direction at once: ${labels}. Together they represent a broader risk picture than any one of them alone.`,
    }),
  ];
}
