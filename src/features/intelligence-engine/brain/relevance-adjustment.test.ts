import { describe, expect, it } from "vitest";
import { applyUserModelRelevance } from "@/features/intelligence-engine/brain/relevance-adjustment";
import { buildCompoundFinding } from "@/features/intelligence-engine/brain/shared";
import {
  SAMPLE_USER_MODEL,
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";

describe("applyUserModelRelevance", () => {
  it("is the identity function with no user model", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const ranked: RankedFinding[] = [
      {
        id: story.id,
        kind: "story",
        finding: story,
        importance: story.priority,
        suppressed: false,
      },
    ];
    const { adjusted, adjustments } = applyUserModelRelevance(ranked, null);
    expect(adjusted).toBe(ranked);
    expect(adjustments).toEqual([]);
  });

  it("boosts and re-ranks a finding whose entity matches a preferred topic", () => {
    const nvda = buildSignal({
      evaluator: "concentration",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const [nvdaStory] = storiesFromSignals([nvda]);
    const aapl = buildSignal({
      evaluator: "concentration",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const [aaplStory] = storiesFromSignals([aapl]);
    const ranked: RankedFinding[] = [
      { id: aaplStory.id, kind: "story", finding: aaplStory, importance: 50, suppressed: false },
      { id: nvdaStory.id, kind: "story", finding: nvdaStory, importance: 50, suppressed: false },
    ];
    const userModel = { ...SAMPLE_USER_MODEL, preferredTopics: ["NVDA"], ignoredTopics: [] };
    const { adjusted, adjustments } = applyUserModelRelevance(ranked, userModel);
    expect(adjusted[0].id).toBe(nvdaStory.id);
    const adjustment = adjustments.find((entry) => entry.findingId === nvdaStory.id)!;
    expect(adjustment.relevanceMultiplier).toBeGreaterThan(1);
    expect(adjustment.interruptionNudge).toBe(1);
    expect(adjustment.appliedPreferences).toContain("preferredTopics");
  });

  it("dampens a finding whose entity matches an ignored topic", () => {
    const a = buildSignal({
      evaluator: "concentration",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const [story] = storiesFromSignals([a]);
    const ranked: RankedFinding[] = [
      { id: story.id, kind: "story", finding: story, importance: 50, suppressed: false },
    ];
    const userModel = { ...SAMPLE_USER_MODEL, preferredTopics: [], ignoredTopics: ["NVDA"] };
    const { adjustments } = applyUserModelRelevance(ranked, userModel);
    expect(adjustments[0].relevanceMultiplier).toBeLessThan(1);
    expect(adjustments[0].interruptionNudge).toBe(-1);
  });

  it("boosts a compound/conflict finding when the user's risk sensitivity is high", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const b = buildSignal({ evaluator: "single-position-risk" });
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a, b],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const ranked: RankedFinding[] = [
      { id: compound.id, kind: "compound", finding: compound, importance: 50, suppressed: false },
    ];
    const userModel = { ...SAMPLE_USER_MODEL, riskSensitivity: 90 };
    const { adjustments } = applyUserModelRelevance(ranked, userModel);
    expect(adjustments[0].appliedPreferences).toContain("riskSensitivity");
    expect(adjustments[0].relevanceMultiplier).toBeGreaterThan(1);
  });

  it("never mutates the original finding objects it re-orders", () => {
    const a = buildSignal({
      evaluator: "concentration",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const [story] = storiesFromSignals([a]);
    const snapshot = JSON.stringify(story);
    const ranked: RankedFinding[] = [
      { id: story.id, kind: "story", finding: story, importance: 50, suppressed: false },
    ];
    const userModel = { ...SAMPLE_USER_MODEL, preferredTopics: ["NVDA"] };
    applyUserModelRelevance(ranked, userModel);
    expect(JSON.stringify(story)).toBe(snapshot);
  });
});
