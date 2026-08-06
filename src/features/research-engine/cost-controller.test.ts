import { describe, expect, it } from "vitest";
import {
  costClassFits,
  evaluateCollectionBudget,
  evaluatePlanCostGate,
} from "@/features/research-engine/cost-controller";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { buildResearchRequest } from "@/features/research-engine/test-fixtures";

describe("costClassFits", () => {
  it("a lower or equal cost class always fits a higher ceiling", () => {
    expect(costClassFits("LOW", "STANDARD")).toBe(true);
    expect(costClassFits("STANDARD", "STANDARD")).toBe(true);
    expect(costClassFits("ZERO", "HIGH")).toBe(true);
  });

  it("a higher cost class never fits a lower ceiling", () => {
    expect(costClassFits("HIGH", "LOW")).toBe(false);
    expect(costClassFits("STANDARD", "ZERO")).toBe(false);
  });
});

describe("evaluatePlanCostGate", () => {
  it("rejects any plan when the ceiling is ZERO", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumCostClass: "LOW" }));
    const decision = evaluatePlanCostGate(plan, "ZERO");
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toContain("ZERO");
  });

  it("rejects a plan whose cost class exceeds the ceiling", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumCostClass: "HIGH" }));
    const decision = evaluatePlanCostGate(plan, "LOW");
    expect(decision.allowed).toBe(false);
  });

  it("allows a plan whose cost class fits within the ceiling", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumCostClass: "LOW" }));
    const decision = evaluatePlanCostGate(plan, "STANDARD");
    expect(decision.allowed).toBe(true);
  });
});

describe("evaluateCollectionBudget", () => {
  it("allows collection while below the plan's maximumSourceCount", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumSourceCount: 3 }));
    expect(evaluateCollectionBudget(2, plan).allowed).toBe(true);
  });

  it("rejects once the maximumSourceCount is reached", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumSourceCount: 3 }));
    const decision = evaluateCollectionBudget(3, plan);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toContain("3");
  });

  it("rejects when already over the maximumSourceCount", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumSourceCount: 3 }));
    expect(evaluateCollectionBudget(5, plan).allowed).toBe(false);
  });
});
