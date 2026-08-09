import { describe, expect, it } from "vitest";
import { deterministicProvider } from "@/features/ai-analysis/providers/deterministic-provider";
import {
  aiAnalysisResultSchema,
  aiChatResponseSchema,
  aiExplanationSchema,
  aiMetricExplanationSchema,
} from "@/features/ai-analysis/response-schema";
import type {
  AssetAnalysisInput,
  PersonalIntelligenceContext,
  PortfolioAnalysisInput,
  ReasoningExplainInput,
} from "@/features/ai-analysis/types";
import { buildHolding } from "@/lib/mock-portfolio-data";

const EMPTY_CONTEXT: PersonalIntelligenceContext = {
  portfolio: null,
  watchlist: null,
  news: [],
  summary: [],
  generatedAt: new Date().toISOString(),
};

const CONTEXT_WITH_PORTFOLIO: PersonalIntelligenceContext = {
  ...EMPTY_CONTEXT,
  portfolio: {
    overview: {
      healthScore: 72,
      healthLevel: "Good",
      diversificationIndex: 60,
      riskRating: "moderate",
    },
    topContributors: [
      {
        symbol: "AAPL",
        name: "Apple",
        totalReturn: 500,
        totalReturnPercent: 12.5,
        weightPercent: 30,
      },
    ],
    topDetractors: [
      {
        symbol: "TSLA",
        name: "Tesla",
        totalReturn: -200,
        totalReturnPercent: -8.2,
        weightPercent: 15,
      },
    ],
    concentration: [],
    riskObservations: [],
  },
};

describe("deterministicProvider.chatPersonalIntelligence", () => {
  it("returns a schema-valid response for a matched intent with data", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      CONTEXT_WITH_PORTFOLIO,
      "How is my portfolio doing?",
    );
    expect(aiChatResponseSchema.safeParse(response).success).toBe(true);
    expect(response.provider).toBe("deterministic");
    expect(response.model).toBeNull();
    expect(response.relatedAssets).toEqual(expect.arrayContaining(["AAPL", "TSLA"]));
    expect(response.confidence).toBe(85);
    expect(response.warnings.length).toBeGreaterThan(0);
  });

  it("never invents a related asset that isn't present in the supplied context", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      CONTEXT_WITH_PORTFOLIO,
      "How is my portfolio doing?",
    );
    for (const symbol of response.relatedAssets) {
      const knownSymbols = [
        ...CONTEXT_WITH_PORTFOLIO.portfolio!.topContributors.map((m) => m.symbol),
        ...CONTEXT_WITH_PORTFOLIO.portfolio!.topDetractors.map((m) => m.symbol),
      ];
      expect(knownSymbols).toContain(symbol);
    }
  });

  it("gives an honest low-confidence 'no data' answer for a matched intent with nothing to report", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      EMPTY_CONTEXT,
      "What's happening in my portfolio?",
    );
    expect(response.confidence).toBe(35);
    expect(response.relatedAssets).toEqual([]);
    expect(response.answer.toLowerCase()).toContain("don't have any portfolio");
  });

  it("returns the lowest confidence and the standard limitation message for an unmatched question", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      EMPTY_CONTEXT,
      "What's the meaning of life?",
    );
    expect(response.confidence).toBe(15);
    expect(response.relatedAssets).toEqual([]);
    expect(response.answer).toContain("Ask Wavjor is currently limited to");
  });

  it("always includes at least one warning (never financial advice)", async () => {
    for (const question of [
      "portfolio",
      "risk",
      "watchlist",
      "news",
      "summary today",
      "gibberish",
    ]) {
      const response = await deterministicProvider.chatPersonalIntelligence(
        EMPTY_CONTEXT,
        question,
      );
      expect(response.warnings.length).toBeGreaterThan(0);
    }
  });

  it("is deterministic — same input always produces the same output", async () => {
    const first = await deterministicProvider.chatPersonalIntelligence(
      CONTEXT_WITH_PORTFOLIO,
      "portfolio performance",
    );
    const second = await deterministicProvider.chatPersonalIntelligence(
      CONTEXT_WITH_PORTFOLIO,
      "portfolio performance",
    );
    expect(first.answer).toBe(second.answer);
    expect(first.confidence).toBe(second.confidence);
    expect(first.relatedAssets).toEqual(second.relatedAssets);
  });
});

const ASSET_INPUT: AssetAnalysisInput = {
  symbol: "AAPL",
  name: "Apple Inc.",
  price: 230,
  changePercent: 6.2,
  currency: "USD",
  volume: 5_000_000,
  peRatio: 28.4,
  revenueGrowth: 0.18,
  profitMargin: 0.25,
  debtToEquity: 1.8,
  currentRatio: 0.9,
  revenue: 90_000_000_000,
  netIncome: 20_000_000_000,
};

describe("deterministicProvider.analyzeAsset (Phase 6)", () => {
  it("returns a schema-valid AiAnalysisResult", async () => {
    const result = await deterministicProvider.analyzeAsset(ASSET_INPUT);
    expect(aiAnalysisResultSchema.safeParse(result).success).toBe(true);
    expect(result.provider).toBe("deterministic");
  });

  it("only produces a catalyst when the input plausibly supports one, never fabricated", async () => {
    const flat = await deterministicProvider.analyzeAsset({
      ...ASSET_INPUT,
      changePercent: 0.1,
      revenueGrowth: 0.02,
    });
    expect(flat.catalysts).toEqual([]);

    const strong = await deterministicProvider.analyzeAsset(ASSET_INPUT);
    expect(strong.catalysts.length).toBeGreaterThan(0);
  });

  it("relatedAssets is always empty — AssetAnalysisInput carries no other symbol to reference", async () => {
    const result = await deterministicProvider.analyzeAsset(ASSET_INPUT);
    expect(result.relatedAssets).toEqual([]);
  });
});

describe("deterministicProvider.analyzePortfolio (Phase 6)", () => {
  const holding = buildHolding({
    symbol: "BTC",
    name: "Bitcoin",
    shares: 1,
    avgPrice: 50_000,
    currentPrice: 60_000,
    currency: "USD",
    assetType: "crypto",
  });
  const input: PortfolioAnalysisInput = { holdings: [holding], cashBalance: 1000 };

  it("returns a schema-valid AiAnalysisResult", async () => {
    const result = await deterministicProvider.analyzePortfolio(input);
    expect(aiAnalysisResultSchema.safeParse(result).success).toBe(true);
  });

  it("relatedAssets only ever contains a symbol from the supplied holdings", async () => {
    const result = await deterministicProvider.analyzePortfolio(input);
    for (const symbol of result.relatedAssets) {
      expect(input.holdings.map((h) => h.symbol)).toContain(symbol);
    }
  });

  it("returns empty relatedAssets/catalysts for an empty portfolio, never invented", async () => {
    const result = await deterministicProvider.analyzePortfolio({ holdings: [], cashBalance: 0 });
    expect(result.relatedAssets).toEqual([]);
    expect(result.catalysts).toEqual([]);
  });
});

describe("deterministicProvider.explainMetric (Phase 6)", () => {
  it("returns a schema-valid AiMetricExplanation for a known metric", async () => {
    const result = await deterministicProvider.explainMetric({
      metricKey: "pe_ratio",
      metricLabel: "P/E",
      metricValue: "28.4",
      subject: "AAPL",
    });
    expect(aiMetricExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.explanation.toLowerCase()).toContain("price-to-earnings");
    expect(result.whyItMatters).toContain("28.4");
  });

  it("gives an honest fallback (not a crash) for an unrecognized metric key", async () => {
    const result = await deterministicProvider.explainMetric({
      metricKey: "totally_unknown_metric",
      metricLabel: "Mystery Metric",
      metricValue: "42",
      subject: "AAPL",
    });
    expect(aiMetricExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.explanation.length).toBeGreaterThan(0);
  });

  it("returns an empty whyItMatters when no real value is supplied, rather than inventing commentary", async () => {
    const result = await deterministicProvider.explainMetric({
      metricKey: "pe_ratio",
      metricLabel: "P/E",
      metricValue: "—",
      subject: "AAPL",
    });
    expect(result.whyItMatters).toBe("");
  });
});

/**
 * Wavjor Intelligence Engine's AI Interpreter (section 27) — deterministic
 * side. This is also this suite's "AI unavailable fallback" coverage
 * (section 35): the deterministic provider needs no network access and no
 * API key, so a story is always explainable even when OpenAI is
 * unreachable/unconfigured — exactly what section 28 requires ("Wavjor
 * Intelligence must still function deterministically").
 */
describe("deterministicProvider.explainIntelligenceStory (Wavjor Intelligence Engine)", () => {
  it("never invents a fact beyond the supplied summary/evidence", async () => {
    const result = await deterministicProvider.explainIntelligenceStory({
      headline: "Technology concentration is high",
      summary: "Technology represents 45.0% of your portfolio right now.",
      evidence: [
        {
          metric: "Category allocation",
          value: "45.0%",
          unit: null,
          source: "computePortfolioMetrics().allocation",
          timeframe: "current",
        },
      ],
      priorityBand: "HIGH",
    });
    expect(aiExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.explanation).toContain("45.0%");
    expect(result.explanation).toContain("Category allocation");
    expect(result.provider).toBe("deterministic");
  });

  it("handles a story with no evidence without crashing (missing-data case)", async () => {
    const result = await deterministicProvider.explainIntelligenceStory({
      headline: "Nothing notable",
      summary: "Nothing stands out right now.",
      evidence: [],
      priorityBand: "LOW",
    });
    expect(aiExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.explanation).toBe("Nothing stands out right now.");
  });
});

describe("deterministicProvider.explainBrainFinding (Wavjor Intelligence Brain)", () => {
  it("never invents a fact beyond the supplied summary/evidence for a plain story", async () => {
    const result = await deterministicProvider.explainBrainFinding({
      kind: "story",
      headline: "Technology concentration is high",
      summary: "Technology represents 45.0% of your portfolio right now.",
      evidence: [
        {
          metric: "Category allocation",
          value: "45.0%",
          unit: null,
          source: "computePortfolioMetrics().allocation",
          timeframe: "current",
        },
      ],
      confidence: 82,
      priorityBand: "HIGH",
    });
    expect(aiExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.explanation).toContain("45.0%");
    expect(result.provider).toBe("deterministic");
  });

  it("presents both sides and uncertainty for a conflict finding, never resolving which side is correct", async () => {
    const result = await deterministicProvider.explainBrainFinding({
      kind: "conflict",
      headline: "NVDA: strong performance, but also a real risk factor",
      summary:
        "NVDA is up 12% and driving your returns. At the same time, NVDA concentration is elevated relative to your total portfolio.",
      evidence: [
        { metric: "Total return", value: "12", unit: "%", source: "test", timeframe: "current" },
        { metric: "Concentration", value: "45", unit: "%", source: "test", timeframe: "current" },
      ],
      confidence: 70,
      priorityBand: "HIGH",
    });
    expect(result.explanation).toContain("up 12%");
    expect(result.explanation).toContain("concentration is elevated");
    expect(result.explanation.toLowerCase()).toMatch(/uncertain|not resolved|both sides/);
    // Never a trade instruction.
    expect(result.explanation).not.toMatch(/\b(buy|sell|strong buy|strong sell)\b/i);
  });

  it("frames a compound finding as reinforcing signals, not a new independent fact", async () => {
    const result = await deterministicProvider.explainBrainFinding({
      kind: "compound",
      headline: "US Stocks concentration is reinforced by NVDA",
      summary:
        "US Stocks makes up a significant share of your portfolio, and NVDA adds its own risk on top.",
      evidence: [],
      confidence: 75,
      priorityBand: "MEDIUM",
    });
    expect(result.explanation.toLowerCase()).toContain("reinforc");
    expect(result.explanation).toContain("US Stocks makes up a significant share");
  });

  it("handles a finding with no evidence without crashing", async () => {
    const result = await deterministicProvider.explainBrainFinding({
      kind: "story",
      headline: "Nothing notable",
      summary: "Nothing stands out right now.",
      evidence: [],
      confidence: 50,
      priorityBand: "LOW",
    });
    expect(aiExplanationSchema.safeParse(result).success).toBe(true);
  });
});

describe("deterministicProvider.explainResearchResult (Phase 2C.3 AI Research Presenter — required deterministic fallback)", () => {
  const BASE_INPUT = {
    question: "What drove NVDA's move today?",
    status: "COMPLETED" as const,
    evidenceSummary: "Collected 2 evidence items (1 primary) for: What drove NVDA's move today?",
    confidenceTier: "HIGH" as const,
    sourceCount: 2,
    independentSourceCount: 2,
    contradictions: [],
    hypotheses: [],
    missingEvidenceTypes: [],
  };

  it("is a fully functional, schema-valid response with zero AI/network involvement", async () => {
    const result = await deterministicProvider.explainResearchResult(BASE_INPUT);
    expect(aiExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.provider).toBe("deterministic");
    expect(result.model).toBeNull();
  });

  it("returns ONLY prose (AiExplanation) — never a field that could be mistaken for status/confidence/evidence/contradictions/hypotheses", async () => {
    const result = await deterministicProvider.explainResearchResult(BASE_INPUT);
    expect(Object.keys(result).sort()).toEqual(
      ["explanation", "generatedAt", "model", "provider"].sort(),
    );
  });

  it("never invents a status/confidence/source count beyond what was supplied — every real value appears verbatim in the prose", async () => {
    const result = await deterministicProvider.explainResearchResult(BASE_INPUT);
    expect(result.explanation).toContain(BASE_INPUT.evidenceSummary);
    expect(result.explanation).toContain("2 sources");
  });

  it("acknowledges a real contradiction without resolving which side is correct", async () => {
    const result = await deterministicProvider.explainResearchResult({
      ...BASE_INPUT,
      status: "CONFLICTING_EVIDENCE",
      contradictions: [
        {
          kind: "direct",
          description: 'a states: "up 5%" — b states: "down 6%". Neither side is resolved.',
        },
      ],
    });
    expect(result.explanation).toContain("disagreement");
    expect(result.explanation.toLowerCase()).not.toMatch(/is correct|is right|the winner/);
  });

  it("presents hypotheses as competing possibilities, carrying their own real status/confidence through unchanged", async () => {
    const result = await deterministicProvider.explainResearchResult({
      ...BASE_INPUT,
      hypotheses: [
        { statement: "Earnings-related event.", status: "SUPPORTED", confidence: 72 },
        { statement: "Macro event.", status: "PROPOSED", confidence: 40 },
      ],
    });
    expect(result.explanation).toContain("Earnings-related event.");
    expect(result.explanation).toContain("SUPPORTED");
    expect(result.explanation).toContain("72/100");
    expect(result.explanation).toContain("Macro event.");
    expect(result.explanation).toContain("PROPOSED");
  });

  it("is honest about missing evidence types rather than papering over the gap", async () => {
    const result = await deterministicProvider.explainResearchResult({
      ...BASE_INPUT,
      status: "PARTIAL",
      missingEvidenceTypes: ["macro"],
    });
    expect(result.explanation).toContain("macro");
  });

  it("never outputs a BUY/SELL trade instruction", async () => {
    const result = await deterministicProvider.explainResearchResult(BASE_INPUT);
    expect(result.explanation).not.toMatch(/\b(buy|sell|strong buy|strong sell)\b/i);
  });

  it("degrades gracefully for INSUFFICIENT_EVIDENCE/FAILED without crashing", async () => {
    const insufficient = await deterministicProvider.explainResearchResult({
      ...BASE_INPUT,
      status: "INSUFFICIENT_EVIDENCE",
      confidenceTier: "INSUFFICIENT",
      sourceCount: 0,
      independentSourceCount: 0,
    });
    expect(aiExplanationSchema.safeParse(insufficient).success).toBe(true);

    const failed = await deterministicProvider.explainResearchResult({
      ...BASE_INPUT,
      status: "FAILED",
      evidenceSummary: "Budget exhausted.",
    });
    expect(aiExplanationSchema.safeParse(failed).success).toBe(true);
  });
});

describe("deterministicProvider.explainReasoningResult (Phase 4C AI Reasoning Presenter — required deterministic fallback)", () => {
  const BASE_INPUT: ReasoningExplainInput = {
    headline: "AAPL is down 4% today",
    status: "COMPLETED",
    primaryConclusion: {
      statement: "Broad sector rotation, not company-specific news.",
      causalLanguageTier: "CONSISTENT_WITH",
      status: "SUPPORTED",
    },
    alternativeConclusions: [
      {
        statement: "An earnings-related move.",
        causalLanguageTier: "MAY_BE_RELATED_TO",
        status: "PLAUSIBLE",
      },
    ],
    unresolvedQuestions: [],
    scenarios: [],
    confidenceTier: "MODERATE",
    uncertaintyLevel: "LOW",
    uncertaintyReasons: [],
    timeHorizon: "SHORT_TERM",
    missingEvidenceTypes: [],
    nextConsideration: null,
    researchNeeded: null,
  };

  it("is a fully functional, schema-valid response with zero AI/network involvement", async () => {
    const result = await deterministicProvider.explainReasoningResult(BASE_INPUT);
    expect(aiExplanationSchema.safeParse(result).success).toBe(true);
    expect(result.provider).toBe("deterministic");
    expect(result.model).toBeNull();
  });

  it("returns ONLY prose (AiExplanation) — never a field that could be mistaken for status/confidence/scenarios/conclusions", async () => {
    const result = await deterministicProvider.explainReasoningResult(BASE_INPUT);
    expect(Object.keys(result).sort()).toEqual(
      ["explanation", "generatedAt", "model", "provider"].sort(),
    );
  });

  it("states the real primary conclusion verbatim, never strengthening its causal-language tier", async () => {
    const result = await deterministicProvider.explainReasoningResult(BASE_INPUT);
    expect(result.explanation).toContain("Broad sector rotation, not company-specific news.");
    expect(result.explanation).toContain("consistent with");
    expect(result.explanation.toLowerCase()).not.toMatch(/\bcaused by\b/);
  });

  it("reports an honest 'multiple explanations' fallback when there is no primary conclusion — never fabricates one", async () => {
    const result = await deterministicProvider.explainReasoningResult({
      ...BASE_INPUT,
      status: "CONFLICTING_EVIDENCE",
      primaryConclusion: null,
    });
    expect(result.explanation).toContain("multiple explanations");
  });

  it("reports an honest 'insufficient evidence' fallback when there is no primary conclusion and no alternatives", async () => {
    const result = await deterministicProvider.explainReasoningResult({
      ...BASE_INPUT,
      status: "INSUFFICIENT_EVIDENCE",
      primaryConclusion: null,
      alternativeConclusions: [],
    });
    expect(result.explanation).toContain("Evidence is insufficient");
  });

  it("presents alternative conclusions as competing, carrying their own real causal tier/status through unchanged", async () => {
    const result = await deterministicProvider.explainReasoningResult(BASE_INPUT);
    expect(result.explanation).toContain("An earnings-related move.");
    expect(result.explanation).toContain("may be related to");
    expect(result.explanation).toContain("plausible");
  });

  it("is honest about missing evidence and unresolved questions rather than papering over the gap", async () => {
    const result = await deterministicProvider.explainReasoningResult({
      ...BASE_INPUT,
      status: "PARTIAL",
      missingEvidenceTypes: ["macro"],
      unresolvedQuestions: ["Is this sector-wide or company-specific?"],
    });
    expect(result.explanation).toContain("macro");
    expect(result.explanation).toContain("Is this sector-wide or company-specific?");
  });

  it("mentions a real research-needed notice honestly, without triggering anything itself", async () => {
    const result = await deterministicProvider.explainReasoningResult({
      ...BASE_INPUT,
      researchNeeded: { reason: "No independent source has confirmed this yet." },
    });
    expect(result.explanation).toContain("No independent source has confirmed this yet.");
  });

  it("never outputs a BUY/SELL trade instruction", async () => {
    const result = await deterministicProvider.explainReasoningResult(BASE_INPUT);
    expect(result.explanation).not.toMatch(/\b(buy|sell|strong buy|strong sell)\b/i);
  });

  it("degrades gracefully for every result status without crashing", async () => {
    const statuses: ReasoningExplainInput["status"][] = [
      "COMPLETED",
      "PARTIAL",
      "INSUFFICIENT_EVIDENCE",
      "CONFLICTING_EVIDENCE",
      "NO_REASONING_NEEDED",
      "FAILED",
      "EXPIRED",
      "CANCELLED",
    ];
    for (const status of statuses) {
      const result = await deterministicProvider.explainReasoningResult({
        ...BASE_INPUT,
        status,
        primaryConclusion: status === "COMPLETED" ? BASE_INPUT.primaryConclusion : null,
      });
      expect(aiExplanationSchema.safeParse(result).success).toBe(true);
    }
  });
});

describe("deterministicProvider.chatPersonalIntelligence — Wavjor Intelligence grounding (section 29)", () => {
  it("a 'why' question grounds its answer in context.intelligenceStories, the same evidence the Dashboard shows", async () => {
    const contextWithIntelligence: PersonalIntelligenceContext = {
      ...EMPTY_CONTEXT,
      intelligenceStories: [
        {
          headline: "Technology concentration is high",
          summary: "Technology is 45% of your portfolio.",
          priorityBand: "HIGH",
          direction: "negative",
        },
      ],
    };
    const response = await deterministicProvider.chatPersonalIntelligence(
      contextWithIntelligence,
      "Why is my technology concentration elevated?",
    );
    expect(response.answer).toContain("Technology is 45%");
  });

  it("gives an honest 'nothing to explain' answer when there are no real intelligence stories, never a fabricated one", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      EMPTY_CONTEXT,
      "Why is my portfolio doing this?",
    );
    expect(response.answer.toLowerCase()).toContain("nothing");
  });

  it("grounds a 'why' answer in context.brainFindings (compound/conflict) even with no plain intelligenceStories", async () => {
    const contextWithBrainFindings: PersonalIntelligenceContext = {
      ...EMPTY_CONTEXT,
      brainFindings: [
        {
          kind: "conflict",
          headline: "NVDA: strong performance, but also a real risk factor",
          summary: "NVDA is up 12%. At the same time, NVDA concentration is elevated.",
          priorityBand: "HIGH",
          confidence: 70,
        },
      ],
    };
    const response = await deterministicProvider.chatPersonalIntelligence(
      contextWithBrainFindings,
      "Why is my portfolio elevated right now?",
    );
    expect(response.answer).toContain("Conflict detected");
    expect(response.answer).toContain("NVDA is up 12%");
  });

  it("grounds a 'why' answer in context.nextConsideration when present", async () => {
    const contextWithNextConsideration: PersonalIntelligenceContext = {
      ...EMPTY_CONTEXT,
      nextConsideration: {
        category: "REVIEW_EXPOSURE",
        headline: "Review exposure: US Stocks concentration",
        rationale: "US Stocks makes up a significant share of your portfolio.",
      },
    };
    const response = await deterministicProvider.chatPersonalIntelligence(
      contextWithNextConsideration,
      "Why is my portfolio elevated right now?",
    );
    expect(response.answer).toContain("Worth considering next");
    expect(response.answer).toContain("US Stocks makes up a significant share");
  });

  it("grounds a 'why' answer in context.memoryContext (Phase 3C Sprint 2) when present", async () => {
    const contextWithMemory: PersonalIntelligenceContext = {
      ...EMPTY_CONTEXT,
      memoryContext: ["This has appeared 3 times recently (worsening)."],
    };
    const response = await deterministicProvider.chatPersonalIntelligence(
      contextWithMemory,
      "Why is my portfolio elevated right now?",
    );
    expect(response.answer).toContain("This has appeared 3 times recently");
  });

  it("still gives the honest 'nothing to explain' answer when memoryContext is also empty", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      { ...EMPTY_CONTEXT, memoryContext: [] },
      "Why is my portfolio doing this?",
    );
    expect(response.answer.toLowerCase()).toContain("nothing");
  });
});

describe("deterministicProvider.chatPersonalIntelligence — Fusion situations (Phase 5I)", () => {
  const SITUATION_CONTEXT: PersonalIntelligenceContext = {
    ...EMPTY_CONTEXT,
    situations: [
      {
        subject: "AAPL",
        relatedSymbols: ["AAPL"],
        kind: "asset-move",
        facts: ["Price change over the last ~5 trading days: -8.3%"],
        scope:
          "The move appears specific to AAPL rather than driven by its sector or the broader market.",
        tone: "negative",
        importance: "HIGH",
        confidence: 64,
        personalNote:
          "You hold AAPL — about 22% of your portfolio. This affects how relevant it is to you, not how significant the situation itself is.",
        cautions: [
          "Wavjor can see the move, but does not yet have enough evidence to establish the reason.",
        ],
        researchSuggestion:
          "Wavjor has not established the cause — a Research run (which you can start yourself) could investigate it.",
        dataState: "live",
        eventDataState: "none",
      },
    ],
  };

  it("answers a queried-symbol question from the matching situation with its deterministic confidence", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      SITUATION_CONTEXT,
      "Why is AAPL down?",
    );
    expect(response.answer).toContain("-8.3%");
    expect(response.answer).toContain("specific to AAPL");
    expect(response.answer).toContain("enough evidence to establish the reason");
    expect(response.relatedAssets).toEqual(["AAPL"]);
    // Deterministic Fusion confidence is authoritative — not the intent-template 85/35/15.
    expect(response.confidence).toBe(64);
  });

  it("grounds a general why-question in the top situation when no symbol is named", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      SITUATION_CONTEXT,
      "why did things move today?",
    );
    expect(response.answer).toContain("AAPL");
    expect(response.confidence).toBe(64);
  });

  it("mentions the research suggestion without triggering anything", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      SITUATION_CONTEXT,
      "Why is AAPL down?",
    );
    expect(response.answer).toContain("Research run");
    expect(response.answer).toContain("start");
  });

  it("passes through sample-data disclosure for a simulated situation", async () => {
    const simulated: PersonalIntelligenceContext = {
      ...EMPTY_CONTEXT,
      situations: [
        {
          ...SITUATION_CONTEXT.situations![0],
          dataState: "sample",
          cautions: [
            "Part of this is based on illustrative sample data, not verified live information.",
          ],
        },
      ],
    };
    const response = await deterministicProvider.chatPersonalIntelligence(
      simulated,
      "Why is AAPL down?",
    );
    expect(response.answer).toContain("illustrative sample data");
  });

  it("falls back to pre-5I behavior when the question matches no situation", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      SITUATION_CONTEXT,
      "what is on my watchlist?",
    );
    expect(response.answer).not.toContain("-8.3%");
  });

  it("still validates against the unchanged response schema", async () => {
    const response = await deterministicProvider.chatPersonalIntelligence(
      SITUATION_CONTEXT,
      "Why is AAPL down?",
    );
    expect(aiChatResponseSchema.safeParse(response).success).toBe(true);
  });

  it("Phase 5 audit fix (4F): an empty situations array (Fusion unavailable) degrades gracefully to exactly pre-5I behavior", async () => {
    const emptySituations: PersonalIntelligenceContext = { ...EMPTY_CONTEXT, situations: [] };
    const response = await deterministicProvider.chatPersonalIntelligence(
      emptySituations,
      "Why is AAPL down?",
    );
    expect(aiChatResponseSchema.safeParse(response).success).toBe(true);
    expect(response.answer.length).toBeGreaterThan(0);
    expect(response.warnings.length).toBeGreaterThan(0);
  });

  it("Phase 5 audit fix (4F): a context with situations entirely omitted (undefined) behaves identically to an empty array", async () => {
    const withoutSituationsField: PersonalIntelligenceContext = { ...SITUATION_CONTEXT };
    delete withoutSituationsField.situations;
    const withSituations = await deterministicProvider.chatPersonalIntelligence(
      SITUATION_CONTEXT,
      "what is on my watchlist?",
    );
    const withoutSituations = await deterministicProvider.chatPersonalIntelligence(
      withoutSituationsField,
      "what is on my watchlist?",
    );
    expect(withSituations.answer).toBe(withoutSituations.answer);
  });
});
