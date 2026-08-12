import { describe, expect, it } from "vitest";
import {
  buildCompoundFinding,
  buildConflictFinding,
} from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";
import type {
  IntelligenceSignal,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type { FindingCategory } from "@/components/dashboard/intelligence-types";
import {
  buildWhatMattersFindings,
  categoryForRankedEntry,
  MAX_WHAT_MATTERS_FINDINGS,
  selectThemeDiverseEntries,
  themeForRankedEntry,
} from "@/components/dashboard/intelligence-surface-helpers";

const FINDING_CATEGORIES: FindingCategory[] = [
  "PORTFOLIO RISK",
  "PERFORMANCE",
  "MARKET",
  "WATCHLIST",
  "VOLATILITY",
  "OPPORTUNITY",
  "STRESS",
  "OTHER",
];

function rankedStory(
  signals: IntelligenceSignal[],
  overrides: Partial<Pick<RankedFinding, "importance" | "suppressed">> = {},
): RankedFinding {
  const [story] = storiesFromSignals(signals);
  return {
    id: story.id,
    kind: "story",
    finding: story,
    importance: overrides.importance ?? story.priority,
    suppressed: overrides.suppressed ?? false,
  };
}

function signalMap(signals: IntelligenceSignal[]): Map<string, IntelligenceSignal> {
  return new Map(signals.map((signal) => [signal.id, signal] as const));
}

describe("categoryForRankedEntry", () => {
  it("maps a story to a category via its anchor (highest-priority) signal's evaluator", () => {
    const concentration = buildSignal({ evaluator: "concentration" });
    const entry = rankedStory([concentration]);
    expect(categoryForRankedEntry(entry, signalMap([concentration]))).toBe("PORTFOLIO RISK");
  });

  it("maps performance-driver -> PERFORMANCE, watchlist-signal -> WATCHLIST, emerging-opportunity -> OPPORTUNITY", () => {
    const performance = buildSignal({ evaluator: "performance-driver" });
    const watchlist = buildSignal({ evaluator: "watchlist-signal" });
    const opportunity = buildSignal({ evaluator: "emerging-opportunity" });
    expect(categoryForRankedEntry(rankedStory([performance]), signalMap([performance]))).toBe(
      "PERFORMANCE",
    );
    expect(categoryForRankedEntry(rankedStory([watchlist]), signalMap([watchlist]))).toBe(
      "WATCHLIST",
    );
    expect(categoryForRankedEntry(rankedStory([opportunity]), signalMap([opportunity]))).toBe(
      "OPPORTUNITY",
    );
  });

  it("categorizes a compounding-portfolio-risk compound as PORTFOLIO RISK regardless of constituent evaluator", () => {
    const concentration = buildSignal({ evaluator: "concentration", direction: "negative" });
    const diversification = buildSignal({ evaluator: "diversification", direction: "negative" });
    const compound = buildCompoundFinding({
      relationshipKind: "compounding-portfolio-risk",
      constituents: [concentration, diversification],
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      headline: "h",
      summary: "s",
    });
    const entry: RankedFinding = {
      id: compound.id,
      kind: "compound",
      finding: compound,
      importance: 80,
      suppressed: false,
    };
    expect(categoryForRankedEntry(entry, signalMap([concentration, diversification]))).toBe(
      "PORTFOLIO RISK",
    );
  });

  it("categorizes a same-category compound from its anchor constituent's evaluator", () => {
    const performanceA = buildSignal({ evaluator: "performance-driver" });
    const performanceB = buildSignal({ evaluator: "performance-driver" });
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [performanceA, performanceB],
      entity: performanceA.entity,
      headline: "h",
      summary: "s",
    });
    const entry: RankedFinding = {
      id: compound.id,
      kind: "compound",
      finding: compound,
      importance: 80,
      suppressed: false,
    };
    expect(categoryForRankedEntry(entry, signalMap([performanceA, performanceB]))).toBe(
      "PERFORMANCE",
    );
  });

  it("maps a conflict via its conflictKind", () => {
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
    const entry: RankedFinding = {
      id: conflict.id,
      kind: "conflict",
      finding: conflict,
      importance: 80,
      suppressed: false,
    };
    expect(categoryForRankedEntry(entry, signalMap([a, b]))).toBe("PERFORMANCE");
  });

  it("falls back to OTHER when the anchor signal can't be resolved", () => {
    const entry = rankedStory([buildSignal({ evaluator: "concentration" })]);
    expect(categoryForRankedEntry(entry, new Map())).toBe("OTHER");
  });

  it("never returns a raw EvaluatorId string — every result is one of the fixed FindingCategory values", () => {
    const evaluators = [
      "concentration",
      "single-position-risk",
      "diversification",
      "stress-exposure",
      "watchlist-signal",
      "performance-driver",
      "performance-drag",
      "market-environment",
      "market-session",
      "historical-volatility",
      "emerging-opportunity",
      "portfolio-health",
    ] as const;

    for (const evaluator of evaluators) {
      const signal = buildSignal({ evaluator });
      const category = categoryForRankedEntry(rankedStory([signal]), signalMap([signal]));
      expect(FINDING_CATEGORIES).toContain(category);
      expect(category).not.toBe(evaluator);
    }
  });
});

describe("themeForRankedEntry / selectThemeDiverseEntries", () => {
  it("groups concentration, diversification, single-position-risk, and portfolio-health under one CONCENTRATION theme even with different anchor entities", () => {
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    const diversification = buildSignal({
      evaluator: "diversification",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const singlePosition = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "BTC", label: "BTC" },
    });
    const portfolioHealth = buildSignal({
      evaluator: "portfolio-health",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const signals = [concentration, diversification, singlePosition, portfolioHealth];
    const byId = signalMap(signals);
    for (const signal of signals) {
      expect(themeForRankedEntry(rankedStory([signal]), byId)).toBe("CONCENTRATION");
    }
  });

  it("categorizes a compounding-portfolio-risk compound as CONCENTRATION regardless of constituents", () => {
    const concentration = buildSignal({ evaluator: "concentration", direction: "negative" });
    const diversification = buildSignal({ evaluator: "diversification", direction: "negative" });
    const compound = buildCompoundFinding({
      relationshipKind: "compounding-portfolio-risk",
      constituents: [concentration, diversification],
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
      headline: "h",
      summary: "s",
    });
    const entry: RankedFinding = {
      id: compound.id,
      kind: "compound",
      finding: compound,
      importance: 80,
      suppressed: false,
    };
    expect(themeForRankedEntry(entry, signalMap([concentration, diversification]))).toBe(
      "CONCENTRATION",
    );
  });

  it("gives two different watchlist findings distinct themes — sharing a FindingCategory alone never collapses them", () => {
    const watchlistA = buildSignal({
      evaluator: "watchlist-signal",
      entity: { type: "watchlist-asset", symbol: "TSLA", label: "TSLA" },
    });
    const watchlistB = buildSignal({
      evaluator: "watchlist-signal",
      entity: { type: "watchlist-asset", symbol: "AMD", label: "AMD" },
    });
    const byId = signalMap([watchlistA, watchlistB]);
    const themeA = themeForRankedEntry(rankedStory([watchlistA]), byId);
    const themeB = themeForRankedEntry(rankedStory([watchlistB]), byId);
    expect(themeA).not.toBe(themeB);
  });

  it("is deterministic — the same entry always resolves to the same theme", () => {
    const signal = buildSignal({ evaluator: "concentration" });
    const byId = signalMap([signal]);
    const entry = rankedStory([signal]);
    expect(themeForRankedEntry(entry, byId)).toBe(themeForRankedEntry(entry, byId));
  });

  it("selectThemeDiverseEntries keeps only the first (strongest, already importance-sorted) entry per theme and never reorders the survivors", () => {
    const concentrationA = buildSignal({ evaluator: "concentration" });
    const concentrationB = buildSignal({ evaluator: "diversification" });
    const performance = buildSignal({ evaluator: "performance-driver" });
    const byId = signalMap([concentrationA, concentrationB, performance]);
    const entries = [
      rankedStory([concentrationA], { importance: 90 }),
      rankedStory([performance], { importance: 85 }),
      rankedStory([concentrationB], { importance: 80 }),
    ];
    const diverse = selectThemeDiverseEntries(entries, byId);
    expect(diverse.map((entry) => entry.id)).toEqual([entries[0].id, entries[1].id]);
  });
});

describe("buildWhatMattersFindings", () => {
  function contextWithRanked(
    ranked: RankedFinding[],
    signals: IntelligenceSignal[],
  ): WavjorIntelligenceContext {
    return {
      stories: [],
      signals,
      generatedAt: new Date().toISOString(),
      brain: {
        compoundFindings: [],
        conflictFindings: [],
        ranked,
        evidenceGraph: { nodes: [], edges: [] },
        reasoningRequests: [],
        researchRequests: [],
        decisions: [],
        hypothesesByFinding: {},
        nextConsideration: null,
        relevanceAdjustments: [],
      },
    };
  }

  it("returns an empty array when nothing survives suppression (calm empty state)", () => {
    const signal = buildSignal({ evaluator: "concentration" });
    const entry = rankedStory([signal], { suppressed: true });
    const findings = buildWhatMattersFindings(contextWithRanked([entry], [signal]), {}, {});
    expect(findings).toEqual([]);
  });

  it("renders exactly 1 card for 1 genuinely surviving finding — never padded", () => {
    const signal = buildSignal({ evaluator: "concentration" });
    const entry = rankedStory([signal]);
    const findings = buildWhatMattersFindings(contextWithRanked([entry], [signal]), {}, {});
    expect(findings).toHaveLength(1);
  });

  it("renders exactly 2 cards for 2 surviving findings", () => {
    const signalA = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    const signalB = buildSignal({
      evaluator: "performance-driver",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const entryA = rankedStory([signalA], { importance: 90 });
    const entryB = rankedStory([signalB], { importance: 80 });
    const findings = buildWhatMattersFindings(
      contextWithRanked([entryA, entryB], [signalA, signalB]),
      {},
      {},
    );
    expect(findings).toHaveLength(2);
  });

  it("caps at MAX_WHAT_MATTERS_FINDINGS (3) when 4+ findings survive, keeping the top 3 in order", () => {
    const signals = Array.from({ length: 4 }, (_, index) =>
      buildSignal({
        evaluator: "watchlist-signal",
        entity: { type: "watchlist-asset", symbol: `SYM${index}`, label: `SYM${index}` },
        confidence: 90 - index,
      }),
    );
    const entries = signals.map((signal, index) =>
      rankedStory([signal], { importance: 100 - index }),
    );
    const findings = buildWhatMattersFindings(contextWithRanked(entries, signals), {}, {});
    expect(findings).toHaveLength(MAX_WHAT_MATTERS_FINDINGS);
    expect(findings.map((f) => f.title)).toEqual(["SYM0", "SYM1", "SYM2"]);
  });

  it("never revives a suppressed finding to fill the 3-slot cap", () => {
    const kept = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    const suppressedA = buildSignal({
      evaluator: "performance-driver",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const suppressedB = buildSignal({
      evaluator: "market-environment",
      entity: { type: "market-index", symbol: "SPX", label: "S&P 500" },
    });
    const entries = [
      rankedStory([kept], { importance: 90 }),
      rankedStory([suppressedA], { importance: 85, suppressed: true }),
      rankedStory([suppressedB], { importance: 80, suppressed: true }),
    ];
    const findings = buildWhatMattersFindings(
      contextWithRanked(entries, [kept, suppressedA, suppressedB]),
      {},
      {},
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].title).toBe("Crypto");
  });

  it("preserves the Brain's own importance ordering", () => {
    const high = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    const low = buildSignal({
      evaluator: "performance-driver",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    // Deliberately pass entries in a NON-importance order — buildWhatMattersFindings
    // must trust the array order it's given (the Brain's own sort), not re-sort.
    const entries = [
      rankedStory([low], { importance: 40 }),
      rankedStory([high], { importance: 95 }),
    ];
    const findings = buildWhatMattersFindings(contextWithRanked(entries, [high, low]), {}, {});
    expect(findings.map((f) => f.title)).toEqual(["AAPL", "Crypto"]);
  });

  it("collapses 3 concentration-family findings to only the strongest one (Section 3 visual-correction pass)", () => {
    const single = buildSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "BTC", label: "BTC" },
    });
    const concentration = buildSignal({
      evaluator: "concentration",
      entity: { type: "category", symbol: null, label: "Crypto" },
    });
    const diversification = buildSignal({
      evaluator: "diversification",
      entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    });
    const entries = [
      rankedStory([single], { importance: 95 }),
      rankedStory([concentration], { importance: 90 }),
      rankedStory([diversification], { importance: 85 }),
    ];
    const findings = buildWhatMattersFindings(
      contextWithRanked(entries, [single, concentration, diversification]),
      {},
      {},
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].title).toBe("BTC");
  });

  it("lets a concentration finding and a performance finding both survive (different themes)", () => {
    const concentration = buildSignal({ evaluator: "concentration" });
    const performance = buildSignal({
      evaluator: "performance-driver",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const entries = [
      rankedStory([concentration], { importance: 90 }),
      rankedStory([performance], { importance: 85 }),
    ];
    const findings = buildWhatMattersFindings(
      contextWithRanked(entries, [concentration, performance]),
      {},
      {},
    );
    expect(findings).toHaveLength(2);
  });

  it("lets concentration + market + opportunity all survive and fill all 3 ranked slots", () => {
    const concentration = buildSignal({ evaluator: "concentration" });
    const market = buildSignal({
      evaluator: "market-environment",
      entity: { type: "market-index", symbol: "SPX", label: "S&P 500" },
    });
    const opportunity = buildSignal({
      evaluator: "emerging-opportunity",
      entity: { type: "holding", symbol: "NVDA", label: "NVDA" },
    });
    const entries = [
      rankedStory([concentration], { importance: 90 }),
      rankedStory([market], { importance: 85 }),
      rankedStory([opportunity], { importance: 80 }),
    ];
    const findings = buildWhatMattersFindings(
      contextWithRanked(entries, [concentration, market, opportunity]),
      {},
      {},
    );
    expect(findings).toHaveLength(3);
  });

  it("never pads back to 3 after a theme collapse — 3 concentration-family findings still render as 1 card, not 3", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const b = buildSignal({ evaluator: "diversification" });
    const c = buildSignal({ evaluator: "portfolio-health" });
    const entries = [
      rankedStory([a], { importance: 90 }),
      rankedStory([b], { importance: 85 }),
      rankedStory([c], { importance: 80 }),
    ];
    const findings = buildWhatMattersFindings(contextWithRanked(entries, [a, b, c]), {}, {});
    expect(findings).toHaveLength(1);
  });

  it("falls back to context.stories (category OTHER) when context.brain is null", () => {
    const signal = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([signal]);
    const context: WavjorIntelligenceContext = {
      stories: [story],
      signals: [signal],
      generatedAt: new Date().toISOString(),
      brain: null,
    };
    const findings = buildWhatMattersFindings(context, {}, {});
    expect(findings).toHaveLength(1);
    expect(findings[0].category).toBe("OTHER");
  });
});
