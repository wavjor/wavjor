import { describe, expect, it } from "vitest";
import { runConflictEngine } from "@/features/intelligence-engine/brain/conflict-engine";
import { buildSignal } from "@/features/intelligence-engine/brain/test-fixtures";

describe("runConflictEngine", () => {
  it("returns [] for no signals", () => {
    expect(runConflictEngine([])).toEqual([]);
  });

  it("aggregates conflicts from multiple rules and sorts by severity desc", () => {
    const performer = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 90,
      personalImpact: 90,
    });
    const risk = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 60,
      personalImpact: 40,
    });
    const market = buildSignal({
      evaluator: "market-environment",
      direction: "negative",
      entity: { type: "market-index", symbol: null, label: "S&P 500" },
    });
    const personal = buildSignal({
      evaluator: "portfolio-health",
      direction: "positive",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const findings = runConflictEngine([performer, risk, market, personal]);
    expect(findings.length).toBeGreaterThan(0);
    const severities = findings.map((finding) => finding.severity);
    expect(severities).toEqual([...severities].sort((a, b) => b - a));
  });

  it("never produces a finding id twice", () => {
    const performer = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const risk = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const findings = runConflictEngine([performer, risk]);
    const ids = findings.map((finding) => finding.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
