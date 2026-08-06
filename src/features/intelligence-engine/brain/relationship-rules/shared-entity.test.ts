import { describe, expect, it } from "vitest";
import { detectSharedEntityRelationships } from "@/features/intelligence-engine/brain/relationship-rules/shared-entity";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("detectSharedEntityRelationships", () => {
  it("returns [] with no negative portfolio-wide signal", () => {
    const driver = buildSignal({ evaluator: "concentration", direction: "negative" });
    expect(detectSharedEntityRelationships([driver])).toEqual([]);
  });

  it("returns [] with no negative driver signal", () => {
    const wide = buildSignal({
      evaluator: "portfolio-health",
      direction: "negative",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    expect(detectSharedEntityRelationships([wide])).toEqual([]);
  });

  it("connects portfolio health to its single largest real driver by personalImpact", () => {
    const wide = buildSignal({
      evaluator: "portfolio-health",
      direction: "negative",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const weakDriver = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      personalImpact: 40,
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const strongDriver = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      personalImpact: 90,
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    const [finding] = detectSharedEntityRelationships([wide, weakDriver, strongDriver]);
    expect(finding.signalIds).toEqual([wide.id, strongDriver.id]);
    expect(finding.headline).toContain("US Stocks");
    expect(finding.headline).toContain("health");
  });

  it("labels a diversification finding distinctly from a health finding", () => {
    const wide = buildSignal({
      evaluator: "diversification",
      direction: "negative",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const driver = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      personalImpact: 90,
    });
    const [finding] = detectSharedEntityRelationships([wide, driver]);
    expect(finding.headline).toContain("diversification");
  });
});
