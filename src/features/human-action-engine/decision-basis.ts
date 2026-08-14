import type { ActionReason, ActionReasonCategory } from "@/features/human-action-engine/types";

/**
 * Production Semantic + Risk-Fit Cleanup V1 Phase 2 — deterministic
 * presentation-level reason PROVENANCE, never a new policy. Every value
 * here is derived purely from `ActionReasonCategory`s the Human Action
 * Engine already computes (`action-policy.ts`, unchanged) — this module
 * adds no gate, no threshold, no new decision input. It only answers "is
 * the CURRENT action explainable mainly by market evidence, my personal
 * risk fit, this specific position's risk, portfolio concentration,
 * available capital, or a mix of these" so a user can tell within 5
 * seconds whether a recommendation is about the market or about them.
 */
export type DecisionBasis =
  | "MARKET_THESIS"
  | "PERSONAL_RISK_FIT"
  | "POSITION_RISK"
  | "CONCENTRATION"
  | "CAPITAL"
  | "MIXED";

export const DECISION_BASIS_LABEL: Record<DecisionBasis, string> = {
  MARKET_THESIS: "Market evidence",
  PERSONAL_RISK_FIT: "Your risk profile",
  POSITION_RISK: "This position",
  CONCENTRATION: "Portfolio concentration",
  CAPITAL: "Available capital",
  MIXED: "Multiple factors",
};

/**
 * `PROFILE_INCOMPLETE` maps to `PERSONAL_RISK_FIT` — both describe "Wavjor
 * can't yet fully compare this against who you are as an investor," the
 * closest real bucket to a generic "personal" reason. Every
 * `ActionReasonCategory` has an explicit mapping (no `default` branch) so a
 * future new category is a compile error here, not a silent `MARKET_THESIS`
 * misclassification.
 */
const BASIS_BY_REASON_CATEGORY: Record<ActionReasonCategory, DecisionBasis> = {
  THESIS_STRONG: "MARKET_THESIS",
  THESIS_DETERIORATING: "MARKET_THESIS",
  CRITICAL_CONTRADICTION: "MARKET_THESIS",
  LOW_EVIDENCE_COVERAGE: "MARKET_THESIS",
  HIGH_AGREEMENT: "MARKET_THESIS",
  WAITING_FOR_CONFIRMATION: "MARKET_THESIS",
  STABLE_NO_CHANGE: "MARKET_THESIS",
  RISK_MISMATCH: "PERSONAL_RISK_FIT",
  ASSET_EXCLUDED: "PERSONAL_RISK_FIT",
  PROFILE_INCOMPLETE: "PERSONAL_RISK_FIT",
  PROFIT_PROTECTION: "POSITION_RISK",
  LOSS_TOLERANCE: "POSITION_RISK",
  COST_BASIS_UNKNOWN: "POSITION_RISK",
  CONCENTRATION_HIGH: "CONCENTRATION",
  CAPITAL_CONSTRAINT: "CAPITAL",
};

/**
 * `reasons` should be the decision's own primary + supporting reasons (the
 * actual drivers of the action) — never `cautionReasons` (secondary
 * caveats that don't themselves explain WHY the action was chosen). An
 * empty/unrecognized input honestly falls back to `MARKET_THESIS` (every
 * action ultimately traces back to a market-evidence read at minimum,
 * never a fabricated "mixed" for a single-cause decision).
 */
export function classifyDecisionBasis(reasons: ActionReason[]): DecisionBasis {
  const buckets = new Set(reasons.map((reason) => BASIS_BY_REASON_CATEGORY[reason.category]));
  if (buckets.size === 0) return "MARKET_THESIS";
  if (buckets.size === 1) return [...buckets][0]!;
  return "MIXED";
}
