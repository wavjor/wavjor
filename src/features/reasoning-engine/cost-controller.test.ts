import { describe, expect, it } from "vitest";
import {
  boundHypotheses,
  boundScenarios,
  costClassFits,
  evaluateReasoningCostGate,
  MAX_HYPOTHESIS_COUNT,
  MAX_SCENARIO_COUNT,
} from "@/features/reasoning-engine/cost-controller";

describe("evaluateReasoningCostGate — ZERO rejection", () => {
  it("rejects ZERO with a real reason", () => {
    const decision = evaluateReasoningCostGate("ZERO");
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.reason.length).toBeGreaterThan(0);
    }
  });

  it("allows LOW, STANDARD, and HIGH", () => {
    expect(evaluateReasoningCostGate("LOW")).toEqual({ allowed: true });
    expect(evaluateReasoningCostGate("STANDARD")).toEqual({ allowed: true });
    expect(evaluateReasoningCostGate("HIGH")).toEqual({ allowed: true });
  });
});

describe("costClassFits", () => {
  it("fits when costClass is at or below the ceiling", () => {
    expect(costClassFits("LOW", "STANDARD")).toBe(true);
    expect(costClassFits("STANDARD", "STANDARD")).toBe(true);
  });

  it("does not fit when costClass exceeds the ceiling", () => {
    expect(costClassFits("HIGH", "LOW")).toBe(false);
  });
});

describe("boundHypotheses / boundScenarios — mandatory ceilings", () => {
  it("truncates a hypothesis list longer than MAX_HYPOTHESIS_COUNT", () => {
    const items = Array.from({ length: 10 }, (_, i) => `h${i}`);
    const bounded = boundHypotheses(items);
    expect(bounded).toHaveLength(MAX_HYPOTHESIS_COUNT);
    expect(bounded).toEqual(items.slice(0, MAX_HYPOTHESIS_COUNT));
  });

  it("leaves a shorter hypothesis list untouched", () => {
    const items = ["h1", "h2"];
    expect(boundHypotheses(items)).toEqual(items);
  });

  it("truncates a scenario list longer than MAX_SCENARIO_COUNT", () => {
    const items = Array.from({ length: 6 }, (_, i) => `s${i}`);
    expect(boundScenarios(items)).toHaveLength(MAX_SCENARIO_COUNT);
  });

  it("never reorders — preserves prefix order exactly", () => {
    const items = ["z", "a", "m"];
    expect(boundHypotheses(items)).toEqual(["z", "a", "m"]);
  });
});
