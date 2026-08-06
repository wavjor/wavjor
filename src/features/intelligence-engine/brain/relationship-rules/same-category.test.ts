import { describe, expect, it } from "vitest";
import { detectSameCategoryRelationships } from "@/features/intelligence-engine/brain/relationship-rules/same-category";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("detectSameCategoryRelationships", () => {
  it("returns [] when there are no concentration signals", () => {
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    expect(detectSameCategoryRelationships([holdingRisk])).toEqual([]);
  });

  it("returns [] when there are no holding-risk signals", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    expect(detectSameCategoryRelationships([concentration])).toEqual([]);
  });

  it("links a category concentration signal to a same-category holding risk signal", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "US Stocks" },
      confidence: 90,
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 70,
    });
    const [finding] = detectSameCategoryRelationships([concentration, holdingRisk]);
    expect(finding).toBeDefined();
    expect(finding.relationshipKind).toBe("same-category");
    expect(finding.signalIds).toEqual([concentration.id, holdingRisk.id]);
    expect(finding.confidence).toBe(70);
    expect(finding.headline).toContain("US Stocks");
    expect(finding.headline).toContain("NVDA");
  });

  it("also matches via historical-volatility, not just single-position-risk", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    const volatility = buildSignal({
      evaluator: "historical-volatility",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const [finding] = detectSameCategoryRelationships([concentration, volatility]);
    expect(finding.signalIds).toContain(volatility.id);
  });

  it("does not link signals from unrelated categories", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    expect(detectSameCategoryRelationships([concentration, holdingRisk])).toEqual([]);
  });

  it("ignores holding-risk signals with no symbol", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    expect(detectSameCategoryRelationships([concentration, holdingRisk])).toEqual([]);
  });
});
