import { deriveAiScore, deriveSentiment } from "@/lib/market-data";
import { AI_CHAT_MAX_KEY_POINTS } from "@/features/ai-analysis/response-schema";
import { computePortfolioMetrics } from "@/lib/portfolio-metrics";
import { formatCompactNumber } from "@/lib/utils";
import type {
  AiAnalysisResult,
  AiChatResponse,
  AiExplanation,
  AiMetricExplainInput,
  AiMetricExplanation,
  AiProvider,
  AiSentiment,
  AssetAnalysisInput,
  BrainFindingExplainInput,
  IntelligenceStoryExplainInput,
  PersonalIntelligenceContext,
  PortfolioAnalysisInput,
  ReasoningExplainConclusionSummary,
  ReasoningExplainInput,
  ResearchExplainInput,
} from "@/features/ai-analysis/types";
import type { PersonalSummaryItem } from "@/features/personal-intelligence/types";

/** Shared causal-language phrasing for the Reasoning Engine presenter — mirrors `ReasoningExplainConclusionSummary.causalLanguageTier`'s own closed vocabulary, never a stronger/weaker restatement. */
const CAUSAL_LANGUAGE_LABEL: Record<
  ReasoningExplainConclusionSummary["causalLanguageTier"],
  string
> = {
  CAUSED_BY: "caused by",
  LIKELY_CONTRIBUTED_TO: "likely contributed to",
  CONSISTENT_WITH: "consistent with",
  MAY_BE_RELATED_TO: "may be related to",
  INSUFFICIENT_EVIDENCE: "insufficient evidence to link to",
};

function reasoningConclusionSentence(conclusion: ReasoningExplainConclusionSummary): string {
  return `${conclusion.statement} (${CAUSAL_LANGUAGE_LABEL[conclusion.causalLanguageTier]} the evidence, ${conclusion.status.toLowerCase()}).`;
}

function momentumLabel(changePercent: number): string {
  const magnitude = Math.abs(changePercent);
  if (magnitude >= 5) return "Strong move";
  if (magnitude >= 1.5) return "Moderate move";
  return "Flat / range-bound";
}

const NO_SIGNALS_EXPLANATION =
  "Nothing in your portfolio or watchlist currently stands out enough to explain — your signals look steady, so there's nothing that needs deeper context right now.";

/**
 * One "why this matters" sentence per `PersonalSummaryItem` category —
 * deliberately generic templates parameterized only by fields already on
 * the item (`symbol`/`severity`), never by anything outside
 * `PersonalIntelligenceContext`. This is what keeps these explanations from
 * inventing a fact or a cause: a template can't state a number or an event
 * it was never given, it can only reason in general terms about a category
 * of signal the deterministic layer already decided was significant.
 */
function explainPortfolioRiskItem(item: PersonalSummaryItem): string {
  const subject = item.symbol
    ? `Your position in ${item.symbol}`
    : "The largest concentration in your portfolio";
  return `${subject} increases exposure to a single area, so a move against it could have an outsized effect on your overall portfolio.`;
}

function explainPortfolioPerformanceItem(item: PersonalSummaryItem): string {
  const subject = item.symbol ?? "This position";
  const direction = item.severity === "risk" ? "detracting from" : "contributing to";
  return `${subject} is currently ${direction} your overall performance more than any other holding, so its next move carries more weight than a typical position.`;
}

function explainWatchlistMovementItem(item: PersonalSummaryItem): string {
  const subject = item.symbol ?? "An asset you are tracking";
  return `${subject} has moved significantly today, making it worth monitoring alongside your existing portfolio exposure.`;
}

function explainMarketNewsItem(item: PersonalSummaryItem): string {
  const subject = item.symbol
    ? `an asset you hold or watch (${item.symbol})`
    : "an asset you follow";
  return `This market development is relevant to you because it is connected to ${subject}.`;
}

function explainSummaryItem(item: PersonalSummaryItem): string {
  switch (item.category) {
    case "portfolio-risk":
      return explainPortfolioRiskItem(item);
    case "portfolio-performance":
      return explainPortfolioPerformanceItem(item);
    case "watchlist-movement":
      return explainWatchlistMovementItem(item);
    case "market-news":
      return explainMarketNewsItem(item);
  }
}

/**
 * Ask Wavjor's deterministic responder — a small, explicit set of
 * keyword-matched intents, not a real conversational model. Every answer is
 * built only from fields already on `PersonalIntelligenceContext`; an
 * unmatched question gets an honest limitation message rather than an
 * invented answer. This is what makes the whole chat pipeline (credits →
 * persistence → context → response) testable end to end before any real
 * LLM is wired up.
 */
type ChatIntent = "intelligence" | "portfolio" | "risk" | "watchlist" | "market" | "summary";

const CHAT_INTENT_KEYWORDS: Record<ChatIntent, string[]> = {
  // Checked first (see `matchChatIntent`'s iteration order) — section 29:
  // a "why?" follow-up should ground itself in the same real
  // `intelligenceStories` the Dashboard's Wavjor Intelligence surface shows,
  // not fall through to a narrower risk/portfolio template.
  intelligence: ["why", "explain", "elevated", "worth my attention", "wavjor intelligence"],
  portfolio: [
    "portfolio",
    "holding",
    "position",
    "contributor",
    "detractor",
    "performance",
    "gain",
    "loss",
  ],
  risk: ["risk", "concentrat", "diversif", "exposure"],
  watchlist: ["watchlist", "watching", "tracking", "moved", "movement"],
  market: ["news", "market", "headline", "happening"],
  summary: ["summary", "today", "matter", "attention", "important", "should i"],
};

const CHAT_UNSUPPORTED_MESSAGE =
  "Ask Wavjor is currently limited to questions about your portfolio, watchlist, and relevant market activity.";

function matchChatIntent(question: string): ChatIntent | null {
  const normalized = question.toLowerCase();
  for (const intent of Object.keys(CHAT_INTENT_KEYWORDS) as ChatIntent[]) {
    if (CHAT_INTENT_KEYWORDS[intent].some((keyword) => normalized.includes(keyword))) {
      return intent;
    }
  }
  return null;
}

/**
 * Phase 5: every intent answerer returns this shape instead of a flat
 * string, so `chatPersonalIntelligence` can assemble the structured
 * `AiChatResponse` (answer/keyPoints/relatedAssets/confidence) without any
 * answerer needing to know about that outer contract. `points` are the same
 * sentences that used to be joined into one paragraph — `answer` is still
 * `points.join(" ")`, so existing behavior/wording is unchanged; they're
 * additionally exposed individually as `keyPoints`. `relatedAssets` only
 * ever contains a symbol that was actually read off `context` in this same
 * function — never introduced independently. `hasData` distinguishes a real
 * answer from an honest "nothing to report" fallback, which is what drives
 * `confidence`.
 */
type ChatIntentResult = { points: string[]; relatedAssets: string[]; hasData: boolean };

/** Plain labels for `PersonalContextSituation.kind` — already user-safe vocabulary (the adapter translated every internal enum before it reached this context). */
const SITUATION_KIND_LABEL: Record<string, string> = {
  "asset-event": "a company development",
  "asset-move": "a notable price move",
  "sector-move": "a sector-level move",
  "market-move": "a broad market move",
  "macro-shift": "a macroeconomic shift",
};

/**
 * Phase 5I — grounds a chat answer in the top cross-domain situation the
 * adapter already selected/translated for this question
 * (`context.situations`, see `ai-chat/intelligence-context.ts`). Matches a
 * situation whose symbols the question explicitly mentions, or falls back
 * to the top-ranked situation for why/moved/happening-style questions.
 * Every sentence is copied from the already-translated situation — the
 * causality/sample-data cautions travel with it verbatim, and `confidence`
 * is the situation's own deterministic score, never re-derived here.
 */
function answerFromSituations(
  context: PersonalIntelligenceContext,
  question: string,
): { result: ChatIntentResult; confidence: number } | null {
  const situations = context.situations ?? [];
  if (situations.length === 0) return null;

  const symbolMatched = situations.find((situation) =>
    situation.relatedSymbols.some((symbol) =>
      new RegExp(
        `(^|[^A-Za-z0-9])${symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z0-9]|$)`,
        symbol.length >= 2 ? "i" : "",
      ).test(question),
    ),
  );
  const matched =
    symbolMatched ??
    (/\b(why|moved?|moving|happening|going on|caused?)\b/i.test(question) ? situations[0] : null);
  if (!matched) return null;

  // Assembled most-important-last-dropped: headline line, scope, cautions,
  // and the research suggestion outrank raw fact lines when the schema's
  // key-point cap forces truncation (`AI_CHAT_MAX_KEY_POINTS`).
  const toneSuffix = matched.tone !== "unclear" ? ` (${matched.tone})` : "";
  const points = [
    `${matched.subject}: ${SITUATION_KIND_LABEL[matched.kind] ?? "a situation"}${toneSuffix}.`,
    ...(matched.scope ? [matched.scope] : []),
    ...matched.cautions,
    ...(matched.researchSuggestion ? [matched.researchSuggestion] : []),
    ...matched.facts,
    ...(matched.personalNote ? [matched.personalNote] : []),
  ].slice(0, AI_CHAT_MAX_KEY_POINTS);

  return {
    result: { points, relatedAssets: matched.relatedSymbols, hasData: true },
    confidence: matched.confidence,
  };
}

/**
 * Section 29's deterministic-provider counterpart to the OpenAI provider's
 * automatic full-context grounding: reads `context.intelligenceStories`
 * (populated by `buildIntelligenceContextSummaries()`, the same real Wavjor
 * Intelligence Engine output the Dashboard renders) so a "why is X elevated"
 * question gets grounded in the exact same evidence, even without a real
 * model doing the reasoning. Extended for the Brain integration to also
 * ground in `context.brainFindings` (top compound/conflict findings) and
 * `context.nextConsideration` (the Brain's own single selected next
 * consideration) — the same compressed summaries the OpenAI provider
 * receives automatically via its full-context JSON payload, surfaced here
 * explicitly since this provider has no model to read that JSON itself.
 */
function answerIntelligenceIntent(context: PersonalIntelligenceContext): ChatIntentResult {
  const stories = context.intelligenceStories ?? [];
  const brainFindings = context.brainFindings ?? [];
  const nextConsideration = context.nextConsideration;
  const researchFindings = context.researchFindings ?? [];
  const memoryContext = context.memoryContext ?? [];

  if (
    stories.length === 0 &&
    brainFindings.length === 0 &&
    !nextConsideration &&
    researchFindings.length === 0 &&
    memoryContext.length === 0
  ) {
    return {
      points: ["Nothing from Wavjor Intelligence stands out enough to explain right now."],
      relatedAssets: [],
      hasData: false,
    };
  }

  const points: string[] = [
    ...stories.slice(0, 3).map((story) => `${story.headline}. ${story.summary}`),
    ...brainFindings
      .slice(0, 2)
      .map((finding) =>
        finding.kind === "conflict"
          ? `Conflict detected: ${finding.headline}. ${finding.summary}`
          : `${finding.headline}. ${finding.summary}`,
      ),
  ];
  if (nextConsideration) {
    points.push(
      `Worth considering next: ${nextConsideration.headline}. ${nextConsideration.rationale}`,
    );
  }
  // Phase 2C.3 — already-cached Research Engine results only (never a
  // reason to trigger a new research run from this read-only chat path).
  points.push(
    ...researchFindings
      .slice(0, 2)
      .map(
        (finding) =>
          `Research on "${finding.question}": ${finding.evidenceSummary} (${finding.status.toLowerCase().replace(/_/g, " ")}, ${finding.confidenceTier.toLowerCase()} confidence, ${finding.sourceCount} sources).`,
      ),
  );
  // Phase 3C Sprint 2 — already-compressed, already-deterministic Memory
  // Engine sentences (see `PersonalIntelligenceContext.memoryContext`'s own
  // doc comment) — never re-derived here, only surfaced.
  points.push(...memoryContext.slice(0, 2));

  return { points, relatedAssets: [], hasData: true };
}

function answerPortfolioIntent(context: PersonalIntelligenceContext): ChatIntentResult {
  if (!context.portfolio) {
    return {
      points: [
        "You don't have any portfolio holdings yet, so there's nothing to report on your portfolio right now.",
      ],
      relatedAssets: [],
      hasData: false,
    };
  }
  const { overview, topContributors, topDetractors } = context.portfolio;
  const points: string[] = [
    `Your portfolio health is ${overview.healthLevel} (${overview.healthScore}/100), with a diversification index of ${overview.diversificationIndex}/100 and ${overview.riskRating} concentration risk.`,
  ];
  const relatedAssets: string[] = [];
  if (topContributors[0]) {
    points.push(
      `${topContributors[0].symbol} is your top contributor, up ${topContributors[0].totalReturnPercent.toFixed(1)}%.`,
    );
    relatedAssets.push(topContributors[0].symbol);
  }
  if (topDetractors[0]) {
    points.push(
      `${topDetractors[0].symbol} is your top detractor, down ${Math.abs(topDetractors[0].totalReturnPercent).toFixed(1)}%.`,
    );
    relatedAssets.push(topDetractors[0].symbol);
  }
  return { points, relatedAssets, hasData: true };
}

function answerRiskIntent(context: PersonalIntelligenceContext): ChatIntentResult {
  const observation = context.portfolio?.riskObservations[0];
  const concentration = context.portfolio?.concentration[0];
  const points: string[] = [];
  if (observation) points.push(observation.description);
  if (concentration) points.push(concentration.description);
  if (points.length === 0) {
    return {
      points: ["No elevated risk signals have been detected in your portfolio right now."],
      relatedAssets: [],
      hasData: false,
    };
  }
  return { points, relatedAssets: [], hasData: true };
}

function answerWatchlistIntent(context: PersonalIntelligenceContext): ChatIntentResult {
  if (!context.watchlist) {
    return {
      points: ["You don't have any watchlist symbols yet, so there's nothing to report there."],
      relatedAssets: [],
      hasData: false,
    };
  }
  const { positiveMovers, negativeMovers, recentChanges } = context.watchlist;
  const points: string[] = [];
  const relatedAssets: string[] = [];
  if (positiveMovers[0]) {
    points.push(
      `${positiveMovers[0].symbol} is up ${positiveMovers[0].changePercent.toFixed(1)}% today.`,
    );
    relatedAssets.push(positiveMovers[0].symbol);
  }
  if (negativeMovers[0]) {
    points.push(
      `${negativeMovers[0].symbol} is down ${Math.abs(negativeMovers[0].changePercent).toFixed(1)}% today.`,
    );
    relatedAssets.push(negativeMovers[0].symbol);
  }
  if (recentChanges[0]) {
    points.push(`${recentChanges[0].symbol} was ${recentChanges[0].label.toLowerCase()}.`);
    relatedAssets.push(recentChanges[0].symbol);
  }
  if (points.length === 0) {
    return {
      points: ["Nothing on your watchlist has moved significantly today."],
      relatedAssets: [],
      hasData: false,
    };
  }
  return { points, relatedAssets: Array.from(new Set(relatedAssets)), hasData: true };
}

function answerMarketIntent(context: PersonalIntelligenceContext): ChatIntentResult {
  const top = context.news[0];
  if (!top) {
    return {
      points: ["No relevant market news has been found for your portfolio or watchlist right now."],
      relatedAssets: [],
      hasData: false,
    };
  }
  return {
    points: [
      `The most relevant headline right now is "${top.headline}" (${top.source}) — ${top.relevanceReason}`,
    ],
    relatedAssets: [top.symbol],
    hasData: true,
  };
}

function answerSummaryIntent(context: PersonalIntelligenceContext): ChatIntentResult {
  if (context.summary.length === 0) {
    return {
      points: ["Nothing significant requires your attention right now."],
      relatedAssets: [],
      hasData: false,
    };
  }
  const relatedAssets = context.summary
    .map((item) => item.symbol)
    .filter((symbol): symbol is string => Boolean(symbol));
  return {
    points: context.summary.map((item) => item.description),
    relatedAssets: Array.from(new Set(relatedAssets)),
    hasData: true,
  };
}

const CHAT_INTENT_ANSWERERS: Record<
  ChatIntent,
  (context: PersonalIntelligenceContext) => ChatIntentResult
> = {
  intelligence: answerIntelligenceIntent,
  portfolio: answerPortfolioIntent,
  risk: answerRiskIntent,
  watchlist: answerWatchlistIntent,
  market: answerMarketIntent,
  summary: answerSummaryIntent,
};

/** Every deterministic chat turn carries this same caveat — matches the financial-AI-safety rule that a response must always read as analysis/insight, never financial advice. */
const CHAT_STANDARD_WARNING =
  "This is data-driven analysis based on your Wavjor data, not financial advice.";

/**
 * AI Explain (Phase 6) — plain-language definitions for the metrics already
 * shown across Wavjor (`AssetRatiosGrid`'s nine ratios, plus the portfolio-
 * level metrics `computePortfolioMetrics` produces). Keyed by the same
 * `metricKey` callers pass in `AiMetricExplainInput` — a key with no entry
 * here still gets an honest, non-fabricated fallback explanation rather
 * than a crash or a fake definition.
 */
const METRIC_DEFINITIONS: Record<string, string> = {
  pe_ratio:
    "The Price-to-Earnings (P/E) ratio compares a company's share price to its earnings per share — it shows how much investors are currently paying for each dollar of profit.",
  pb_ratio:
    "The Price-to-Book (P/B) ratio compares a company's market value to its book (accounting) value — a way to gauge whether a stock is priced above or below its net asset value.",
  eps: "Earnings Per Share (EPS) is a company's net profit divided by its outstanding shares — a standard measure of per-share profitability.",
  roe: "Return on Equity (ROE) measures how efficiently a company generates profit from shareholders' equity.",
  roa: "Return on Assets (ROA) measures how efficiently a company generates profit from its total assets.",
  debt_to_equity:
    "Debt/Equity compares a company's total debt to its shareholder equity — a common measure of financial leverage.",
  current_ratio:
    "The current ratio compares current assets to current liabilities — a measure of a company's short-term liquidity.",
  gross_margin:
    "Gross margin is revenue minus cost of goods sold, as a percentage of revenue — a measure of production/service efficiency before overhead.",
  operating_margin:
    "Operating margin is operating income as a percentage of revenue — profitability from core operations before interest and taxes.",
  profit_margin:
    "Net profit margin is net income as a percentage of revenue — the share of revenue that ultimately becomes profit.",
  diversification_index:
    "The diversification index (0-100) measures how spread out a portfolio is across asset categories — a higher number means less concentration in any single area.",
  concentration:
    "Concentration measures how much of a portfolio sits in a single position or category — high concentration means the portfolio's performance depends heavily on a small number of holdings.",
  health_score:
    "The portfolio health score (0-100) is a composite measure combining diversification and concentration risk into a single number.",
  volatility:
    "Volatility measures how much an asset's price fluctuates over time — higher volatility means larger, more frequent price swings.",
  drawdown:
    "Drawdown measures the decline from a portfolio's or asset's peak value to a subsequent low — a common way to gauge downside risk actually experienced.",
  allocation:
    "Allocation is the breakdown of a portfolio's value across asset categories (e.g. equities, crypto, cash) — it shapes how the portfolio behaves in different market conditions.",
};

/**
 * The only provider that actually runs right now. No external call, no
 * secret, same-input-same-output by construction (every branch below is a
 * pure function of its input) — reuses the exact scoring functions already
 * used elsewhere in this app (`deriveSentiment`/`deriveAiScore` from
 * `market-data.ts`, `computePortfolioMetrics` from `portfolio-metrics.ts`)
 * rather than a second, parallel scoring model. Every factor/risk line is
 * built only from fields that were actually provided — a null field is
 * simply omitted, never invented.
 */
export const deterministicProvider: AiProvider = {
  name: "deterministic",

  async analyzeAsset(input: AssetAnalysisInput): Promise<AiAnalysisResult> {
    const sentiment = deriveSentiment(input.changePercent);
    const confidence = deriveAiScore(input.changePercent, input.volume ?? 0);
    const momentum = momentumLabel(input.changePercent);

    const keyFactors: string[] = [
      `${input.symbol} is ${input.changePercent >= 0 ? "up" : "down"} ${Math.abs(input.changePercent).toFixed(2)}% today.`,
    ];
    if (input.revenue !== null) {
      keyFactors.push(`Reported revenue of ${formatCompactNumber(input.revenue)}.`);
    }
    if (input.revenueGrowth !== null) {
      keyFactors.push(`Revenue grew ${(input.revenueGrowth * 100).toFixed(1)}% year-over-year.`);
    }
    if (input.profitMargin !== null) {
      keyFactors.push(`Net profit margin stands at ${(input.profitMargin * 100).toFixed(1)}%.`);
    }
    if (input.peRatio !== null) {
      keyFactors.push(`Trading at a P/E of ${input.peRatio.toFixed(1)}.`);
    }

    const risks: string[] = [];
    if (Math.abs(input.changePercent) >= 5) {
      risks.push("Elevated day-of price volatility.");
    }
    if (input.debtToEquity !== null && input.debtToEquity > 1.5) {
      risks.push(`Debt/Equity of ${input.debtToEquity.toFixed(2)} — elevated leverage.`);
    }
    if (input.currentRatio !== null && input.currentRatio < 1) {
      risks.push(
        `Current ratio of ${input.currentRatio.toFixed(2)} — potential liquidity pressure.`,
      );
    }
    if (input.netIncome !== null && input.netIncome < 0) {
      risks.push("Latest reported period showed a net loss.");
    }
    if (risks.length === 0) {
      risks.push("No elevated risk signals from the data currently available.");
    }

    const summary = `${input.name} (${input.symbol}) is ${sentiment} today, ${input.changePercent >= 0 ? "up" : "down"} ${Math.abs(input.changePercent).toFixed(2)}%. ${momentum}.`;

    // Phase 6: forward-looking factors — deliberately conservative, since
    // this input carries no earnings-calendar/analyst-estimate data. Only
    // ever states what today's actual numbers plausibly suggest, never an
    // invented upcoming event.
    const catalysts: string[] = [];
    if (Math.abs(input.changePercent) >= 5) {
      catalysts.push(
        `Continued momentum from today's ${Math.abs(input.changePercent).toFixed(1)}% move could influence near-term direction.`,
      );
    }
    if (input.revenueGrowth !== null && input.revenueGrowth >= 0.15) {
      catalysts.push(
        `Revenue growth of ${(input.revenueGrowth * 100).toFixed(1)}% year-over-year may support continued investor interest.`,
      );
    }

    const now = new Date().toISOString();
    return {
      sentiment,
      confidence,
      score: confidence,
      summary,
      keyFactors,
      risks,
      // No other symbol appears anywhere in `AssetAnalysisInput` — honestly
      // empty rather than inventing a comparable/related ticker.
      relatedAssets: [],
      catalysts,
      momentum,
      generatedAt: now,
      provider: "deterministic",
      model: null,
      sourceDataTimestamp: now,
    };
  },

  async analyzePortfolio(input: PortfolioAnalysisInput): Promise<AiAnalysisResult> {
    const metrics = computePortfolioMetrics(input.holdings, input.cashBalance, input.exchangeRates);
    const topSlice = metrics.allocation[0] ?? null;

    const sentiment: AiSentiment =
      metrics.riskRating === "low"
        ? "bullish"
        : metrics.riskRating === "elevated"
          ? "bearish"
          : "neutral";

    const keyFactors: string[] = [];
    if (topSlice) {
      keyFactors.push(
        `${topSlice.label} makes up ${topSlice.percent.toFixed(0)}% of your portfolio.`,
      );
    }
    keyFactors.push(`Diversification index: ${metrics.diversificationIndex}/100.`);
    if (input.holdings.length > 0) {
      keyFactors.push(
        `Overall unrealized P/L is ${metrics.totalPnlPercent >= 0 ? "+" : ""}${metrics.totalPnlPercent.toFixed(1)}%.`,
      );
    }

    const risks: string[] = [];
    if (topSlice && topSlice.percent > 50) {
      risks.push(`${topSlice.label} concentration is above 50% — limited diversification.`);
    } else if (metrics.riskRating === "elevated") {
      risks.push("Elevated concentration risk across current holdings.");
    }
    if (input.cashBalance <= 0 && input.holdings.length === 0) {
      risks.push("No holdings or cash on record yet.");
    }
    if (risks.length === 0) {
      risks.push("No elevated concentration risk detected from current holdings.");
    }

    const momentum =
      metrics.totalPnlPercent >= 5
        ? "Strong gains"
        : metrics.totalPnlPercent <= -5
          ? "Notable drawdown"
          : "Stable";

    const summary =
      input.holdings.length > 0
        ? `Portfolio health is ${metrics.healthLevel} (${metrics.healthScore}/100) with ${metrics.riskRating} concentration risk.`
        : "No holdings yet — add a position to get a real portfolio analysis.";

    // Phase 6: the single largest position by value (if any) — the one
    // holding whose own price movement would most directly move the whole
    // portfolio, which is exactly what a "related asset" means in this
    // context. Never a symbol outside `input.holdings`.
    const dominantHolding =
      [...input.holdings].sort((a, b) => b.totalValue - a.totalValue)[0] ?? null;
    const relatedAssets = dominantHolding ? [dominantHolding.symbol] : [];

    const catalysts: string[] = [];
    if (topSlice && topSlice.percent > 50 && dominantHolding) {
      catalysts.push(
        `Because ${topSlice.label} dominates your allocation, ${dominantHolding.symbol}'s near-term direction will likely drive your overall portfolio performance.`,
      );
    }

    const now = new Date().toISOString();
    return {
      sentiment,
      confidence: metrics.healthScore,
      score: metrics.healthScore,
      summary,
      keyFactors,
      risks,
      catalysts,
      relatedAssets,
      momentum,
      generatedAt: now,
      provider: "deterministic",
      model: null,
      sourceDataTimestamp: now,
    };
  },

  /**
   * Real prose, not an LLM call: reads `context.summary` — the same
   * deterministically-prioritized items `PersonalSummaryCard` already
   * renders — and turns each into a "why it matters" sentence via the
   * category templates above. Never touches `context.portfolio`/
   * `.watchlist`/`.news` directly, since re-deriving "what's significant"
   * from those would duplicate the prioritization `getPersonalSummary()`
   * already did. An empty `summary` (nothing crossed any V1 threshold)
   * produces an honest neutral sentence, never a fabricated insight.
   */
  async explainPersonalIntelligence(context: PersonalIntelligenceContext): Promise<AiExplanation> {
    const explanation =
      context.summary.length > 0
        ? context.summary.map(explainSummaryItem).join(" ")
        : NO_SIGNALS_EXPLANATION;

    return {
      explanation,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },

  /**
   * Matches `question` against a small fixed set of intents (portfolio/
   * risk/watchlist/market/summary) and answers from `context` fields only —
   * never a real conversational model. An unmatched question gets the same
   * honest limitation message every time, never a guessed answer.
   *
   * `confidence` is a plain function of `hasData`/whether an intent matched
   * at all — not a model's self-assessment, since there's no model here:
   * 85 when the matched intent found real data to report, 35 when it
   * matched but had nothing to report (an honest "you have no holdings yet"
   * answer), 15 when no intent matched at all (`CHAT_UNSUPPORTED_MESSAGE`).
   */
  async chatPersonalIntelligence(
    context: PersonalIntelligenceContext,
    question: string,
  ): Promise<AiChatResponse> {
    // Phase 5I — a question about an asset/move the Fusion adapter already
    // selected a situation for is answered from that situation first: the
    // already-translated facts/scope/cautions ARE the safe answer, and its
    // deterministic confidence is authoritative. Everything else falls
    // through to the pre-5I intent templates unchanged.
    const situationAnswer = answerFromSituations(context, question);
    if (situationAnswer) {
      return {
        answer: situationAnswer.result.points.join(" "),
        keyPoints: situationAnswer.result.points,
        relatedAssets: situationAnswer.result.relatedAssets,
        warnings: [CHAT_STANDARD_WARNING],
        confidence: situationAnswer.confidence,
        generatedAt: new Date().toISOString(),
        provider: "deterministic",
        model: null,
      };
    }

    const intent = matchChatIntent(question);
    const result: ChatIntentResult = intent
      ? CHAT_INTENT_ANSWERERS[intent](context)
      : { points: [CHAT_UNSUPPORTED_MESSAGE], relatedAssets: [], hasData: false };

    const confidence = !intent ? 15 : result.hasData ? 85 : 35;

    return {
      answer: result.points.join(" "),
      keyPoints: result.points,
      relatedAssets: result.relatedAssets,
      warnings: [CHAT_STANDARD_WARNING],
      confidence,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },

  /**
   * AI Explain (Phase 6) — a template lookup, not reasoning: `explanation`
   * comes from `METRIC_DEFINITIONS` (or an honest "not available" fallback
   * for an unrecognized key), and `whyItMatters` only ever restates
   * `metricValue`/`subject` that the caller supplied — never a judgment call
   * about whether that value is "good" or "bad", since this provider has no
   * model to make that call safely.
   */
  async explainMetric(input: AiMetricExplainInput): Promise<AiMetricExplanation> {
    const explanation =
      METRIC_DEFINITIONS[input.metricKey] ??
      `${input.metricLabel} is a metric shown in your Wavjor data. A detailed definition for this specific metric isn't available from the deterministic explainer yet.`;

    const hasValue = input.metricValue.trim().length > 0 && input.metricValue.trim() !== "—";
    const whyItMatters = hasValue
      ? `For ${input.subject}, ${input.metricLabel} is currently ${input.metricValue}.`
      : "";

    return {
      explanation,
      whyItMatters,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },

  /**
   * Wavjor Intelligence Engine's AI Interpreter (section 27), deterministic
   * side: no reasoning happens here — the story's own `summary` (already a
   * plain-language sentence built by `story-engine.ts`/each evaluator's
   * `description`) is returned as-is, with its real evidence appended for
   * traceability. Never adds a fact `input` doesn't already carry.
   */
  async explainIntelligenceStory(input: IntelligenceStoryExplainInput): Promise<AiExplanation> {
    const evidenceLine = input.evidence
      .map(
        (item) =>
          `${item.metric}: ${item.value}${item.unit ?? ""}${item.timeframe ? ` (${item.timeframe})` : ""}`,
      )
      .join("; ");

    const explanation =
      evidenceLine.length > 0 ? `${input.summary} Based on: ${evidenceLine}.` : input.summary;

    return {
      explanation,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },

  /**
   * Wavjor Intelligence Brain explainer, deterministic side: same
   * no-reasoning, return-the-real-summary-as-is approach as
   * `explainIntelligenceStory` above, with one addition — a short, honest
   * framing sentence keyed off `input.kind` (never a new fact) so a compound/
   * conflict finding reads as what it structurally is even without a model.
   * For `kind: "conflict"` this framing sentence is what states the
   * uncertainty explicitly; the two sides themselves come straight from
   * `input.summary`, which `buildConflictFinding()` already guarantees
   * states both.
   */
  async explainBrainFinding(input: BrainFindingExplainInput): Promise<AiExplanation> {
    const evidenceLine = input.evidence
      .map(
        (item) =>
          `${item.metric}: ${item.value}${item.unit ?? ""}${item.timeframe ? ` (${item.timeframe})` : ""}`,
      )
      .join("; ");

    const framing =
      input.kind === "conflict"
        ? "This is a real contradiction Wavjor detected: two genuine signals point in different directions, and this is not resolved one way or the other — both sides below are real, and which one plays out is genuinely uncertain."
        : input.kind === "compound"
          ? "Wavjor detected multiple real signals reinforcing the same underlying pattern, not just one signal in isolation."
          : null;

    const explanation = [
      framing,
      input.summary,
      evidenceLine.length > 0 ? `Based on: ${evidenceLine}.` : null,
    ]
      .filter((part): part is string => Boolean(part))
      .join(" ");

    return {
      explanation,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },

  /**
   * Research Engine (Phase 2C.3) AI Research Presenter, deterministic side —
   * same no-reasoning, state-the-real-facts-as-is approach as
   * `explainBrainFinding` above. Every sentence is built only from fields
   * already on `input`; nothing here adds a number, a source, or a causal
   * claim `input` doesn't already state, and it never resolves a
   * contradiction one way or the other. This is the required fallback (see
   * `AiProvider.explainResearchResult`'s own doc comment) — fully functional
   * on its own, never a degraded stub.
   */
  async explainResearchResult(input: ResearchExplainInput): Promise<AiExplanation> {
    const statusSentence: Record<ResearchExplainInput["status"], string> = {
      COMPLETED: "Research on this finished with full supporting evidence.",
      PARTIAL: "Research on this turned up some supporting evidence, but coverage is incomplete.",
      INSUFFICIENT_EVIDENCE:
        "Research on this did not turn up enough evidence to draw a conclusion.",
      CONFLICTING_EVIDENCE:
        "Research on this turned up a real, unresolved disagreement between sources.",
      FAILED: "Research on this could not be completed.",
    };

    const sourceLine = `${input.sourceCount} source${input.sourceCount === 1 ? "" : "s"} support this (${input.independentSourceCount} independent).`;

    const contradictionLines = input.contradictions.map(
      (contradiction) =>
        `A ${contradiction.kind} disagreement was found: ${contradiction.description}`,
    );

    const hypothesisLines = input.hypotheses.map(
      (hypothesis) =>
        `${hypothesis.statement} (${hypothesis.status}, ${hypothesis.confidence}/100 confidence).`,
    );

    const missingLine =
      input.missingEvidenceTypes.length > 0
        ? `Still missing: ${input.missingEvidenceTypes.join(", ")}.`
        : null;

    const explanation = [
      statusSentence[input.status],
      input.evidenceSummary,
      sourceLine,
      ...contradictionLines,
      ...hypothesisLines,
      missingLine,
    ]
      .filter((part): part is string => Boolean(part && part.trim().length > 0))
      .join(" ");

    return {
      explanation,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },

  /**
   * Reasoning Engine (Phase 4C) AI Reasoning Presenter, deterministic side —
   * same no-reasoning, state-the-real-facts-as-is approach as
   * `explainResearchResult` above. Every sentence is built only from fields
   * already on `input`; nothing here strengthens a causal-language tier,
   * resolves a competing explanation, or adds a scenario/evidence `input`
   * doesn't already state. This is the required fallback (see
   * `AiProvider.explainReasoningResult`'s own doc comment) — fully
   * functional on its own, never a degraded stub.
   */
  async explainReasoningResult(input: ReasoningExplainInput): Promise<AiExplanation> {
    const statusSentence: Record<ReasoningExplainInput["status"], string> = {
      COMPLETED: "Wavjor's reasoning on this finished with a clear conclusion.",
      PARTIAL: "Wavjor's reasoning on this reached a partial conclusion — coverage is incomplete.",
      INSUFFICIENT_EVIDENCE:
        "There isn't enough evidence yet for Wavjor to determine a likely cause.",
      CONFLICTING_EVIDENCE:
        "Wavjor found a real, unresolved disagreement in the evidence for this.",
      NO_REASONING_NEEDED: "Wavjor didn't find an open question here worth reasoning about.",
      FAILED: "Wavjor couldn't complete reasoning on this.",
      EXPIRED: "Wavjor's prior reasoning on this has expired.",
      CANCELLED: "Wavjor's reasoning on this was cancelled before finishing.",
    };

    const primaryLine = input.primaryConclusion
      ? `Primary conclusion: ${reasoningConclusionSentence(input.primaryConclusion)}`
      : input.alternativeConclusions.length > 0
        ? "Current evidence supports multiple explanations, without a single primary conclusion."
        : "Evidence is insufficient to determine a likely cause.";

    const alternativeLines = input.alternativeConclusions.map(
      (conclusion) => `Also possible: ${reasoningConclusionSentence(conclusion)}`,
    );

    const unresolvedLine =
      input.unresolvedQuestions.length > 0
        ? `Still unresolved: ${input.unresolvedQuestions.join(" ")}`
        : null;

    const scenarioLines = input.scenarios.map(
      (scenario) =>
        `${scenario.kind} scenario (${scenario.userImpact.toLowerCase()} impact): ${scenario.conditions.join("; ")}`,
    );

    const uncertaintyLine =
      input.uncertaintyLevel !== "LOW"
        ? `Uncertainty is ${input.uncertaintyLevel.toLowerCase()}: ${input.uncertaintyReasons.join(" ")}`
        : null;

    const missingLine =
      input.missingEvidenceTypes.length > 0
        ? `Still missing: ${input.missingEvidenceTypes.join(", ")}.`
        : null;

    const nextConsiderationLine = input.nextConsideration
      ? `Next, Wavjor suggests watching: ${input.nextConsideration.headline} — ${input.nextConsideration.rationale}`
      : null;

    const researchNeededLine = input.researchNeeded
      ? `More research could help: ${input.researchNeeded.reason}`
      : null;

    const explanation = [
      statusSentence[input.status],
      primaryLine,
      ...alternativeLines,
      unresolvedLine,
      ...scenarioLines,
      uncertaintyLine,
      missingLine,
      nextConsiderationLine,
      researchNeededLine,
    ]
      .filter((part): part is string => Boolean(part && part.trim().length > 0))
      .join(" ");

    return {
      explanation,
      generatedAt: new Date().toISOString(),
      provider: "deterministic",
      model: null,
    };
  },
};
