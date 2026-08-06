import { describe, expect, it } from "vitest";
import { runRelationshipEngine } from "@/features/intelligence-engine/brain/relationship-engine";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("runRelationshipEngine", () => {
  it("returns [] for no signals", () => {
    expect(runRelationshipEngine([])).toEqual([]);
  });

  it("aggregates findings from multiple rules and sorts by priority desc", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "US Stocks" },
      personalImpact: 90,
      confidence: 90,
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      personalImpact: 30,
      confidence: 65,
    });
    const wide = buildSignal({
      evaluator: "portfolio-health",
      direction: "negative",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      personalImpact: 20,
      confidence: 65,
    });
    const findings = runRelationshipEngine([concentration, holdingRisk, wide]);
    expect(findings.length).toBeGreaterThan(0);
    const priorities = findings.map((finding) => finding.priority);
    expect(priorities).toEqual([...priorities].sort((a, b) => b - a));
  });

  it("never produces a finding id twice even if rules could overlap", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const findings = runRelationshipEngine([concentration, holdingRisk]);
    const ids = findings.map((finding) => finding.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
