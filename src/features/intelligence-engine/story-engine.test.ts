import { describe, expect, it } from "vitest";
import { buildStories } from "@/features/intelligence-engine/story-engine";
import { finalizeSignal } from "@/features/intelligence-engine/evaluators/shared";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";

function makeSignal(overrides: Partial<Parameters<typeof finalizeSignal>[0]>): IntelligenceSignal {
  return finalizeSignal({
    id: `id-${Math.random()}`,
    evaluator: "single-position-risk",
    entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    direction: "negative",
    strength: "STRONG",
    confidence: 90,
    personalImpact: 80,
    novelty: 50,
    headline: "Test signal",
    description: "Test description",
    evidence: [{ metric: "m", value: "v", unit: null, source: "s", timeframe: null }],
    ...overrides,
  });
}

describe("buildStories — grouping (section 25)", () => {
  it("groups multiple signals about the same symbol into one story", () => {
    const signals = [
      makeSignal({
        id: "a",
        evaluator: "single-position-risk",
        entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      }),
      makeSignal({
        id: "b",
        evaluator: "historical-volatility",
        entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      }),
    ];
    const stories = buildStories(signals);
    expect(stories).toHaveLength(1);
    expect(stories[0].signalIds).toEqual(["a", "b"]);
  });

  it("does not group unrelated signals about different symbols (never merges just to reduce count)", () => {
    const signals = [
      makeSignal({ id: "a", entity: { type: "holding", symbol: "NVDA", label: "NVDA" } }),
      makeSignal({ id: "b", entity: { type: "holding", symbol: "AAPL", label: "AAPL" } }),
    ];
    expect(buildStories(signals)).toHaveLength(2);
  });

  it("groups portfolio-wide signals sharing the same entity label", () => {
    const signals = [
      makeSignal({
        id: "health",
        evaluator: "portfolio-health",
        entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      }),
      makeSignal({
        id: "div",
        evaluator: "diversification",
        entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      }),
    ];
    expect(buildStories(signals)).toHaveLength(1);
  });

  it("groups all market-index/session signals into one market-context story", () => {
    const signals = [
      makeSignal({
        id: "m1",
        evaluator: "market-environment",
        entity: { type: "market-index", symbol: null, label: "US Market" },
      }),
      makeSignal({
        id: "m2",
        evaluator: "market-environment",
        entity: { type: "market-index", symbol: null, label: "Technology" },
      }),
      makeSignal({
        id: "m3",
        evaluator: "market-session",
        entity: { type: "session", symbol: null, label: "US market session" },
      }),
    ];
    expect(buildStories(signals)).toHaveLength(1);
  });

  it("evidence traceability: a grouped story's evidence includes each constituent signal's evidence", () => {
    const signals = [
      makeSignal({
        id: "a",
        evidence: [{ metric: "Weight", value: "35%", unit: "%", source: "s1", timeframe: null }],
      }),
      makeSignal({
        id: "b",
        evidence: [
          { metric: "Volatility", value: "40%", unit: "%", source: "s2", timeframe: null },
        ],
      }),
    ];
    const [story] = buildStories(signals);
    expect(story.evidence.map((e) => e.source)).toEqual(["s1", "s2"]);
  });

  it("sorts stories by priority descending", () => {
    const signals = [
      makeSignal({
        id: "low",
        entity: { type: "portfolio", symbol: null, label: "Low" },
        personalImpact: 10,
        confidence: 65,
      }),
      makeSignal({
        id: "high",
        entity: { type: "portfolio", symbol: null, label: "High" },
        personalImpact: 95,
        confidence: 95,
      }),
    ];
    const stories = buildStories(signals);
    expect(stories[0].signalIds).toEqual(["high"]);
    expect(stories[0].priority).toBeGreaterThan(stories[1].priority);
  });
});
