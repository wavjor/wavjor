import { describe, expect, it } from "vitest";
import { detectCompoundingPortfolioRisk } from "@/features/intelligence-engine/brain/relationship-rules/compounding-portfolio-risk";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("detectCompoundingPortfolioRisk", () => {
  it("returns [] when fewer than 2 distinct evaluators are negative", () => {
    const a = buildSignal({ evaluator: "concentration", direction: "negative" });
    expect(detectCompoundingPortfolioRisk([a])).toEqual([]);
  });

  it("returns [] when only one evaluator type appears, even with multiple signals", () => {
    const a = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    const b = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    expect(detectCompoundingPortfolioRisk([a, b])).toEqual([]);
  });

  it("combines >=2 distinct negative evaluators into one compounding-risk finding", () => {
    const a = buildSignal({ evaluator: "concentration", direction: "negative" });
    const b = buildSignal({ evaluator: "diversification", direction: "negative" });
    const [finding] = detectCompoundingPortfolioRisk([a, b]);
    expect(finding.relationshipKind).toBe("compounding-portfolio-risk");
    expect(finding.entity).toEqual({ type: "portfolio", symbol: null, label: "Portfolio" });
    expect([...finding.signalIds].sort()).toEqual([a.id, b.id].sort());
  });

  it("ignores positive-direction signals even from otherwise-eligible evaluators", () => {
    const a = buildSignal({ evaluator: "concentration", direction: "positive" });
    const b = buildSignal({ evaluator: "diversification", direction: "negative" });
    expect(detectCompoundingPortfolioRisk([a, b])).toEqual([]);
  });

  it("caps constituents at 4, keeping the highest-priority ones", () => {
    const s1 = buildSignal({ evaluator: "concentration", direction: "negative", confidence: 95 });
    const s2 = buildSignal({ evaluator: "diversification", direction: "negative", confidence: 90 });
    const s3 = buildSignal({ evaluator: "stress-exposure", direction: "negative", confidence: 85 });
    const s4 = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 80,
    });
    const s5 = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      confidence: 61,
      personalImpact: 10,
    });
    const [finding] = detectCompoundingPortfolioRisk([s1, s2, s3, s4, s5]);
    expect(finding.signalIds).toHaveLength(4);
    expect(finding.signalIds).not.toContain(s5.id);
  });
});
