import type { CostBudgetClass } from "@/features/intelligence-engine/brain/types";
import type { CostGateDecision } from "@/features/research-engine/types";

/**
 * Cost Controller (Phase 4B) — reuses the Brain's own `CostBudgetClass`
 * scale (`ZERO|LOW|STANDARD|HIGH`) and `CostGateDecision` shape
 * (`research-engine/types.ts`) verbatim, same "never a second cost
 * vocabulary" discipline `research-engine/cost-controller.ts` already
 * established. "Never upgrade the requested depth" is NOT re-implemented
 * here — it's already a structural guarantee of
 * `context-builder.ts`'s `resolveMode` (Phase 4A.2); this module only adds
 * the two things that weren't there yet: a hard reject on `ZERO` budget,
 * and mandatory hypothesis/scenario ceilings.
 */

const COST_CLASS_ORDER: Record<CostBudgetClass, number> = { ZERO: 0, LOW: 1, STANDARD: 2, HIGH: 3 };

/** True when `costClass` fits within `ceiling` — mirrors `research-engine/cost-controller.ts`'s own `costClassFits`. */
export function costClassFits(costClass: CostBudgetClass, ceiling: CostBudgetClass): boolean {
  return COST_CLASS_ORDER[costClass] <= COST_CLASS_ORDER[ceiling];
}

/**
 * The one real gate: `ZERO` always rejects outright — no reasoning
 * permitted for this finding at all. `LOW`/`STANDARD`/`HIGH` are all
 * allowed here (each is already bounded independently by
 * `MAX_HYPOTHESIS_COUNT`/`MAX_SCENARIO_COUNT` below, not by a second class-
 * specific ceiling in this phase).
 */
export function evaluateReasoningCostGate(tokenBudgetClass: CostBudgetClass): CostGateDecision {
  if (tokenBudgetClass === "ZERO") {
    return {
      allowed: false,
      reason: "Reasoning budget is ZERO for this finding — no reasoning permitted.",
    };
  }
  return { allowed: true };
}

/** Mandatory ceiling — `hypothesis-builder.ts`'s own `EXPLANATORY_CATEGORY_ORDER` (6 categories) already never exceeds this in practice; this is the enforced floor, not merely an observed one. */
export const MAX_HYPOTHESIS_COUNT = 6;
/** Mandatory ceiling — `scenario-builder.ts` already never produces more than one scenario per `ScenarioKind` (4 kinds), so this is a defensive backstop, never a truncation that fires in normal operation. */
export const MAX_SCENARIO_COUNT = 4;

/** Never reorders — a straightforward prefix bound, preserving whatever deterministic order the caller already established. */
export function boundHypotheses<T>(hypotheses: T[]): T[] {
  return hypotheses.slice(0, MAX_HYPOTHESIS_COUNT);
}

export function boundScenarios<T>(scenarios: T[]): T[] {
  return scenarios.slice(0, MAX_SCENARIO_COUNT);
}
