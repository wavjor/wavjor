import type { CostBudgetClass } from "@/features/intelligence-engine/brain/types";
import type { CostGateDecision, ResearchPlan } from "@/features/research-engine/types";

/** Fixed ordering over the Brain's own `CostBudgetClass` scale — reused as-is, never a second cost vocabulary. */
const COST_CLASS_ORDER: Record<CostBudgetClass, number> = { ZERO: 0, LOW: 1, STANDARD: 2, HIGH: 3 };

/** True when `costClass` fits within `ceiling` — e.g. a `LOW`-cost plan fits a `STANDARD` ceiling; a `HIGH`-cost plan never fits a `LOW` ceiling. */
export function costClassFits(costClass: CostBudgetClass, ceiling: CostBudgetClass): boolean {
  return COST_CLASS_ORDER[costClass] <= COST_CLASS_ORDER[ceiling];
}

/**
 * The Cost Controller's pre-collection gate (Phase 2A) — a stateless
 * comparison against the Brain's own `ResearchRequest.maximumCostClass`.
 * Phase 2A has no persisted per-user/global budget ledger yet (see the
 * Architecture Review's `research_cost_ledger` proposal, Phase 2D) — this
 * is the one real gate that exists today; per-connector and aggregate
 * budget gates require real collection and persistence, neither built yet.
 */
export function evaluatePlanCostGate(
  plan: ResearchPlan,
  ceiling: CostBudgetClass,
): CostGateDecision {
  if (ceiling === "ZERO") {
    return {
      allowed: false,
      reason: "Research budget is ZERO for this finding — no research permitted.",
    };
  }
  if (!costClassFits(plan.costClass, ceiling)) {
    return {
      allowed: false,
      reason: `Plan cost class "${plan.costClass}" exceeds the allowed ceiling "${ceiling}".`,
    };
  }
  return { allowed: true };
}

/**
 * The Phase 2A in-collection gate — a plain source-count check the
 * Orchestrator consults once evidence has been collected. Real per-source
 * cost accounting (a connector's own declared `costPerQuery`) is Phase 2B
 * scope, once real connectors with a real `SourceDescriptor` exist.
 */
export function evaluateCollectionBudget(
  sourcesCollectedSoFar: number,
  plan: ResearchPlan,
): CostGateDecision {
  if (sourcesCollectedSoFar >= plan.maximumSourceCount) {
    return {
      allowed: false,
      reason: `Maximum source count (${plan.maximumSourceCount}) already reached.`,
    };
  }
  return { allowed: true };
}
