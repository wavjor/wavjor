import { describe, expect, it } from "vitest";
import { runBrain } from "@/features/intelligence-engine/brain/brain";
import {
  SAMPLE_USER_MODEL,
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";

describe("runBrain", () => {
  it("never throws and returns a valid, empty BrainOutput for empty input", () => {
    const output = runBrain({ signals: [], stories: [] });
    expect(output.compoundFindings).toEqual([]);
    expect(output.conflictFindings).toEqual([]);
    expect(output.ranked).toEqual([]);
    expect(output.evidenceGraph).toEqual({ nodes: [], edges: [] });
    expect(output.reasoningRequests).toEqual([]);
    expect(output.researchRequests).toEqual([]);
    expect(output.decisions).toEqual([]);
    expect(output.hypothesesByFinding).toEqual({});
    expect(output.nextConsideration).toBeNull();
    expect(output.relevanceAdjustments).toEqual([]);
  });

  it("runs the full 12-step pipeline over a realistic mixed signal set", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      direction: "negative",
      entity: { type: "category", symbol: null, label: "US Stocks" },
      confidence: 85,
      personalImpact: 90,
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 80,
      personalImpact: 85,
    });
    const performer = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 90,
      personalImpact: 90,
    });
    const signals = [concentration, holdingRisk, performer];
    const stories = storiesFromSignals(signals);

    const output = runBrain({ signals, stories });

    // Relationship + Conflict engines both fired on this mixed set.
    expect(output.compoundFindings.length).toBeGreaterThan(0);
    expect(output.conflictFindings.length).toBeGreaterThan(0);

    // storyIds are filled in for every compound finding once stories exist.
    for (const compound of output.compoundFindings) {
      expect(Array.isArray(compound.storyIds)).toBe(true);
    }

    // Importance Engine ranked every story + Brain finding.
    expect(output.ranked.length).toBeGreaterThanOrEqual(
      output.compoundFindings.length + output.conflictFindings.length,
    );

    // Evidence Graph traces back to real signals.
    expect(output.evidenceGraph.nodes.some((node) => node.kind === "signal")).toBe(true);

    // Exactly one reasoning + one research request per ranked entry.
    expect(output.reasoningRequests).toHaveLength(output.ranked.length);
    expect(output.researchRequests).toHaveLength(output.ranked.length);

    // Every ranked entry has a hypothesis summary — always insufficient-evidence in Phase 1.
    for (const entry of output.ranked) {
      expect(output.hypothesesByFinding[entry.id]).toEqual({ kind: "insufficient-evidence" });
    }

    // At least one decision was produced, each traceable to a real finding id.
    expect(output.decisions.length).toBeGreaterThan(0);
    const rankedIds = new Set(output.ranked.map((entry) => entry.id));
    expect(output.decisions.every((decision) => rankedIds.has(decision.findingId))).toBe(true);

    // Something real enough exists that Next Consideration isn't null.
    expect(output.nextConsideration).not.toBeNull();

    // No user model supplied -> no relevance adjustments (identity behavior).
    expect(output.relevanceAdjustments).toEqual([]);
  });

  it("applies user-model relevance adjustments when a user model is supplied", () => {
    const a = buildSignal({
      evaluator: "concentration",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      confidence: 85,
    });
    const signals = [a];
    const stories = storiesFromSignals(signals);
    const output = runBrain({ signals, stories, userModel: SAMPLE_USER_MODEL });
    expect(output.relevanceAdjustments).toHaveLength(output.ranked.length);
  });

  it("keeps a suppressed (absorbed) finding present in ranked/decisions, never deleted", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "US Stocks" },
      direction: "negative",
    });
    const holdingRisk = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      direction: "negative",
    });
    const signals = [concentration, holdingRisk];
    const stories = storiesFromSignals(signals);
    const output = runBrain({ signals, stories });

    const suppressedEntries = output.ranked.filter((entry) => entry.suppressed);
    for (const entry of suppressedEntries) {
      expect(output.decisions.some((decision) => decision.findingId === entry.id)).toBe(true);
    }
  });

  it("degrades gracefully (empty findings, non-null output) when signals share no real relationship", () => {
    const isolated = buildSignal({
      evaluator: "watchlist-signal",
      direction: "positive",
      entity: { type: "watchlist-asset", symbol: "SOLO", label: "SOLO" },
    });
    const output = runBrain({ signals: [isolated], stories: storiesFromSignals([isolated]) });
    expect(output.compoundFindings).toEqual([]);
    expect(output.conflictFindings).toEqual([]);
    expect(output.ranked).toHaveLength(1);
    expect(output.decisions.length).toBeGreaterThan(0);
  });
});
