import { buildCompoundFinding } from "@/features/intelligence-engine/brain/shared";
import type { EvaluatorId, IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { CompoundFinding } from "@/features/intelligence-engine/brain/types";

export const SHARED_ENTITY_RULE_EVALUATORS: EvaluatorId[] = [
  "portfolio-health",
  "diversification",
  "concentration",
  "single-position-risk",
];

const PORTFOLIO_WIDE_EVALUATORS: EvaluatorId[] = ["portfolio-health", "diversification"];
const DRIVER_EVALUATORS: EvaluatorId[] = ["concentration", "single-position-risk"];

/**
 * Connects a whole-portfolio state signal (Portfolio Health or
 * Diversification, both already merged with each other by `story-engine.ts`
 * since they share the "Portfolio" entity label) to the single real driver
 * signal most responsible for it — the highest-`personalImpact`
 * Concentration/Single-Position-Risk signal currently negative. Distinct
 * from `same-category` (which connects a category to *multiple* holdings
 * within it): this rule connects the portfolio's overall state to its
 * *one* biggest real contributor, regardless of category.
 */
export function detectSharedEntityRelationships(signals: IntelligenceSignal[]): CompoundFinding[] {
  const portfolioWide = signals.filter(
    (signal) =>
      signal.direction === "negative" && PORTFOLIO_WIDE_EVALUATORS.includes(signal.evaluator),
  );
  if (portfolioWide.length === 0) return [];

  const drivers = signals.filter(
    (signal) => signal.direction === "negative" && DRIVER_EVALUATORS.includes(signal.evaluator),
  );
  if (drivers.length === 0) return [];

  const topDriver = drivers.reduce((strongest, current) =>
    current.personalImpact > strongest.personalImpact ? current : strongest,
  );

  return portfolioWide.map((wideSignal) =>
    buildCompoundFinding({
      relationshipKind: "shared-entity",
      constituents: [wideSignal, topDriver],
      entity: wideSignal.entity,
      headline: `${topDriver.entity.label} is the largest driver behind your portfolio's ${wideSignal.evaluator === "portfolio-health" ? "health" : "diversification"} state`,
      summary: `${wideSignal.description} ${topDriver.description}`,
    }),
  );
}
