import { describe, expect, it } from "vitest";
import { detectPerformanceVsRiskConflicts } from "@/features/intelligence-engine/brain/conflict-rules/performance-vs-risk";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("detectPerformanceVsRiskConflicts", () => {
  it("returns [] without both a positive performer and a negative risk signal", () => {
    const performer = buildSignal({ evaluator: "performance-driver", direction: "positive" });
    expect(detectPerformanceVsRiskConflicts([performer])).toEqual([]);
  });

  it("pairs a positive performer with an overlapping-entity risk signal", () => {
    const performer = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 85,
    });
    const risk = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "US Stocks" },
      confidence: 70,
    });
    const [finding] = detectPerformanceVsRiskConflicts([performer, risk]);
    expect(finding.conflictKind).toBe("performance-vs-risk");
    expect(finding.signalIds).toEqual([performer.id, risk.id]);
    expect(finding.confidence).toBe(70);
    expect(finding.severity).toBe(Math.min(performer.priority, risk.priority));
    // Never decides which side is "correct" — both descriptions must appear.
    expect(finding.summary).toContain(performer.description);
    expect(finding.summary).toContain(risk.description);
  });

  it("does not pair signals about unrelated entities", () => {
    const performer = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const risk = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    expect(detectPerformanceVsRiskConflicts([performer, risk])).toEqual([]);
  });

  it("caps output at 3 pairs, strongest severity first", () => {
    const performer = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const risks = [
      "concentration",
      "single-position-risk",
      "historical-volatility",
      "stress-exposure",
    ].map((evaluator, index) =>
      buildSignal({
        evaluator: evaluator as "concentration",
        direction: "negative",
        entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
        confidence: 90 - index,
      }),
    );
    const findings = detectPerformanceVsRiskConflicts([performer, ...risks]);
    expect(findings).toHaveLength(3);
    const severities = findings.map((finding) => finding.severity);
    expect(severities).toEqual([...severities].sort((a, b) => b - a));
  });
});
