import { describe, expect, it } from "vitest";
import { evaluateStressExposure } from "@/features/intelligence-engine/evaluators/stress-exposure";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";

describe("evaluateStressExposure", () => {
  it("missing/negligible data: zero-impact scenarios are never surfaced", () => {
    const facts = buildMinimalFacts({
      stressScenarios: [
        { id: "btc-drop", label: "If BTC drops 15%", impactValue: 0, impactPercent: 0 },
      ],
    });
    expect(evaluateStressExposure(facts)).toEqual([]);
  });

  it("positive-magnitude case: a real scenario impact produces a signal with 'estimated'/'scenario' language, never a prediction", () => {
    const facts = buildMinimalFacts({
      stressScenarios: [
        {
          id: "tech-pullback",
          label: "If tech sector pulls back 10%",
          impactValue: -5000,
          impactPercent: -8,
        },
      ],
    });
    const [signal] = evaluateStressExposure(facts);
    expect(signal.direction).toBe("negative");
    expect(signal.description).toMatch(/estimated/i);
    expect(signal.description.toLowerCase()).not.toMatch(/will lose|guaranteed/);
  });

  it("boundary: magnitude just under 0.5% is suppressed", () => {
    const facts = buildMinimalFacts({
      stressScenarios: [{ id: "x", label: "If X drops 1%", impactValue: -10, impactPercent: 0.4 }],
    });
    expect(evaluateStressExposure(facts)).toEqual([]);
  });

  it("emits one signal per real scenario", () => {
    const facts = buildMinimalFacts({
      stressScenarios: [
        { id: "a", label: "If A drops", impactValue: -100, impactPercent: 3 },
        { id: "b", label: "If B drops", impactValue: -200, impactPercent: 6 },
      ],
    });
    expect(evaluateStressExposure(facts)).toHaveLength(2);
  });
});
