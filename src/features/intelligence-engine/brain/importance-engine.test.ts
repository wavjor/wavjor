import { describe, expect, it } from "vitest";
import { runImportanceEngine } from "@/features/intelligence-engine/brain/importance-engine";
import {
  buildCompoundFinding,
  buildConflictFinding,
} from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";

describe("runImportanceEngine", () => {
  it("applies a fixed +8 bonus to a compound finding's own priority", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const b = buildSignal({ evaluator: "single-position-risk" });
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a, b],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const ranked = runImportanceEngine({
      stories: [],
      compoundFindings: [compound],
      conflictFindings: [],
    });
    const entry = ranked.find((item) => item.kind === "compound")!;
    expect(entry.importance).toBe(Math.min(100, compound.priority + 8));
  });

  it("applies a fixed +5 bonus to a conflict finding's own priority", () => {
    const a = buildSignal({ evaluator: "performance-driver", direction: "positive" });
    const b = buildSignal({ evaluator: "single-position-risk", direction: "negative" });
    const conflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a,
      b,
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const ranked = runImportanceEngine({
      stories: [],
      compoundFindings: [],
      conflictFindings: [conflict],
    });
    const entry = ranked.find((item) => item.kind === "conflict")!;
    expect(entry.importance).toBe(Math.min(100, conflict.priority + 5));
  });

  it("suppresses a plain story fully absorbed by a higher-importance compound finding", () => {
    const a = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "US Stocks" },
    });
    const [story] = storiesFromSignals([a]);
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const ranked = runImportanceEngine({
      stories: [story],
      compoundFindings: [compound],
      conflictFindings: [],
    });
    const storyEntry = ranked.find((item) => item.kind === "story")!;
    expect(storyEntry.suppressed).toBe(true);
  });

  it("never suppresses a story only partially overlapping a compound finding's signals", () => {
    const b1 = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const b2 = buildSignal({
      evaluator: "historical-volatility",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const [story] = storiesFromSignals([b1, b2]);
    expect(story.signalIds).toEqual(expect.arrayContaining([b1.id, b2.id]));
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [b1],
      entity: b1.entity,
      headline: "h",
      summary: "s",
    });
    const ranked = runImportanceEngine({
      stories: [story],
      compoundFindings: [compound],
      conflictFindings: [],
    });
    const storyEntry = ranked.find((item) => item.kind === "story")!;
    expect(storyEntry.suppressed).toBe(false);
  });

  it("caps primary (non-suppressed) findings at 5, marking the rest suppressed without deleting them", () => {
    const stories = Array.from({ length: 7 }, (_, index) =>
      storiesFromSignals([
        buildSignal({
          evaluator: "concentration",
          entity: { type: "category", symbol: null, label: `Category ${index}` },
          confidence: 90 - index,
        }),
      ]),
    ).flat();
    const ranked = runImportanceEngine({ stories, compoundFindings: [], conflictFindings: [] });
    expect(ranked).toHaveLength(7);
    const nonSuppressed = ranked.filter((entry) => !entry.suppressed);
    expect(nonSuppressed).toHaveLength(5);
  });

  it("orders a conflict ahead of a compound at equal importance (their own priority + fixed bonus tie), both ahead of a lower story", () => {
    // Tuned so compound.priority (72) + 8 == conflict.severity (75) + 5 == 80 —
    // a genuine tie in `importance`, so only KIND_ORDER can decide the order.
    const compoundA = buildSignal({
      evaluator: "concentration",
      strength: "MODERATE",
      confidence: 90,
      personalImpact: 90,
      novelty: 50,
    });
    const compoundB = buildSignal({
      evaluator: "single-position-risk",
      strength: "MODERATE",
      confidence: 90,
      personalImpact: 90,
      novelty: 50,
    });
    expect(compoundA.priority).toBe(72);
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [compoundA, compoundB],
      entity: compoundA.entity,
      headline: "h",
      summary: "s",
    });

    const conflictA = buildSignal({
      evaluator: "performance-driver",
      strength: "MODERATE",
      confidence: 90,
      personalImpact: 98,
      novelty: 50,
    });
    const conflictB = buildSignal({
      evaluator: "single-position-risk",
      strength: "MODERATE",
      confidence: 90,
      personalImpact: 98,
      novelty: 50,
    });
    expect(conflictA.priority).toBe(75);
    const conflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a: conflictA,
      b: conflictB,
      entity: conflictA.entity,
      headline: "h2",
      summary: "s2",
    });

    const [story] = storiesFromSignals([
      buildSignal({
        evaluator: "diversification",
        strength: "MODERATE",
        confidence: 90,
        personalImpact: 10,
        novelty: 50,
      }),
    ]);

    const ranked = runImportanceEngine({
      stories: [story],
      compoundFindings: [compound],
      conflictFindings: [conflict],
    });
    const conflictEntry = ranked.find((entry) => entry.kind === "conflict")!;
    const compoundEntry = ranked.find((entry) => entry.kind === "compound")!;
    expect(conflictEntry.importance).toBe(compoundEntry.importance);

    const kinds = ranked.map((entry) => entry.kind);
    expect(kinds.indexOf("conflict")).toBeLessThan(kinds.indexOf("compound"));
    expect(kinds.indexOf("compound")).toBeLessThan(kinds.indexOf("story"));
  });

  describe("redundant-evaluator absorption (Dashboard diversity fix)", () => {
    const PORTFOLIO_ENTITY = { type: "portfolio" as const, symbol: null, label: "Portfolio" };

    it("absorbs a Portfolio Health signal riding along with an already-covered Diversification signal in a merged story", () => {
      const concentration = buildSignal({ evaluator: "concentration", direction: "negative" });
      const diversification = buildSignal({
        evaluator: "diversification",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      const portfolioHealth = buildSignal({
        evaluator: "portfolio-health",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      // Real story-engine.ts grouping: both entity "Portfolio" -> one merged story.
      const [mergedStory] = storiesFromSignals([diversification, portfolioHealth]);
      expect(mergedStory.signalIds.sort()).toEqual(
        [diversification.id, portfolioHealth.id].sort(),
      );

      const compound = buildCompoundFinding({
        relationshipKind: "compounding-portfolio-risk",
        constituents: [concentration, diversification],
        entity: PORTFOLIO_ENTITY,
        headline: "h",
        summary: "s",
      });

      const ranked = runImportanceEngine({
        stories: [mergedStory],
        compoundFindings: [compound],
        conflictFindings: [],
        signals: [concentration, diversification, portfolioHealth],
      });

      const storyEntry = ranked.find((item) => item.kind === "story")!;
      expect(storyEntry.suppressed).toBe(true);
      // Suppression never deletes or mutates the underlying data.
      expect(mergedStory.signalIds.sort()).toEqual(
        [diversification.id, portfolioHealth.id].sort(),
      );
      expect(compound.signalIds.sort()).toEqual([concentration.id, diversification.id].sort());
      expect(ranked).toContainEqual(storyEntry);
    });

    it("does NOT absorb the merged story when the compound has no Diversification constituent at all", () => {
      const singlePosition = buildSignal({ evaluator: "single-position-risk", direction: "negative" });
      const stressExposure = buildSignal({ evaluator: "stress-exposure", direction: "negative" });
      const diversification = buildSignal({
        evaluator: "diversification",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      const portfolioHealth = buildSignal({
        evaluator: "portfolio-health",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      const [mergedStory] = storiesFromSignals([diversification, portfolioHealth]);

      const compound = buildCompoundFinding({
        relationshipKind: "compounding-portfolio-risk",
        constituents: [singlePosition, stressExposure],
        entity: PORTFOLIO_ENTITY,
        headline: "h",
        summary: "s",
      });

      const ranked = runImportanceEngine({
        stories: [mergedStory],
        compoundFindings: [compound],
        conflictFindings: [],
        signals: [singlePosition, stressExposure, diversification, portfolioHealth],
      });

      const storyEntry = ranked.find((item) => item.kind === "story")!;
      expect(storyEntry.suppressed).toBe(false);
    });

    it("still never absorbs a genuinely distinct signal (e.g. Historical Volatility) merely riding in the same story as a real constituent", () => {
      // Same scenario as the existing "never suppresses a story only
      // partially overlapping" test above, re-asserted with `signals` wired
      // through — the redundancy path must not change this outcome, since
      // historical-volatility has no entry in REDUNDANT_EVALUATOR_OF.
      const singlePosition = buildSignal({
        evaluator: "single-position-risk",
        entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      });
      const volatility = buildSignal({
        evaluator: "historical-volatility",
        entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
      });
      const [story] = storiesFromSignals([singlePosition, volatility]);
      const compound = buildCompoundFinding({
        relationshipKind: "same-category",
        constituents: [singlePosition],
        entity: singlePosition.entity,
        headline: "h",
        summary: "s",
      });

      const ranked = runImportanceEngine({
        stories: [story],
        compoundFindings: [compound],
        conflictFindings: [],
        signals: [singlePosition, volatility],
      });

      const storyEntry = ranked.find((item) => item.kind === "story")!;
      expect(storyEntry.suppressed).toBe(false);
    });

    it("preserves a distinct-entity finding (e.g. AAPL performance) even when a high-importance Portfolio compound exists", () => {
      const concentration = buildSignal({ evaluator: "concentration", direction: "negative" });
      const diversification = buildSignal({
        evaluator: "diversification",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      const compound = buildCompoundFinding({
        relationshipKind: "compounding-portfolio-risk",
        constituents: [concentration, diversification],
        entity: PORTFOLIO_ENTITY,
        headline: "h",
        summary: "s",
      });

      const aaplPerformance = buildSignal({
        evaluator: "performance-driver",
        direction: "positive",
        entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
        personalImpact: 95,
      });
      const [performanceStory] = storiesFromSignals([aaplPerformance]);

      const ranked = runImportanceEngine({
        stories: [performanceStory],
        compoundFindings: [compound],
        conflictFindings: [],
        signals: [concentration, diversification, aaplPerformance],
      });

      const performanceEntry = ranked.find(
        (item) => item.kind === "story" && item.id === performanceStory.id,
      )!;
      expect(performanceEntry.suppressed).toBe(false);
    });

    it("is a no-op (identical to prior behavior) when `signals` is omitted, for backward compatibility", () => {
      const diversification = buildSignal({
        evaluator: "diversification",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      const portfolioHealth = buildSignal({
        evaluator: "portfolio-health",
        direction: "negative",
        entity: PORTFOLIO_ENTITY,
      });
      const [mergedStory] = storiesFromSignals([diversification, portfolioHealth]);
      const compound = buildCompoundFinding({
        relationshipKind: "compounding-portfolio-risk",
        constituents: [diversification],
        entity: PORTFOLIO_ENTITY,
        headline: "h",
        summary: "s",
      });

      // No `signals` passed — the redundancy path can never fire, so this
      // must fall back to plain full-subset behavior (not absorbed, since
      // portfolioHealth's id is never in the compound's own signalIds).
      const ranked = runImportanceEngine({
        stories: [mergedStory],
        compoundFindings: [compound],
        conflictFindings: [],
      });

      const storyEntry = ranked.find((item) => item.kind === "story")!;
      expect(storyEntry.suppressed).toBe(false);
    });
  });
});
