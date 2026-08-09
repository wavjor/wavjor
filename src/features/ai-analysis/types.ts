import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { PortfolioHealthLevel } from "@/lib/portfolio-metrics";
import type { RiskLevel } from "@/lib/mock-dashboard-data";
import type {
  ConcentrationInsight,
  PersonalRelevance,
  PersonalSummaryItem,
  PortfolioMover,
  PortfolioRiskObservation,
  WatchlistChange,
  WatchlistMover,
} from "@/features/personal-intelligence/types";

export type AiSentiment = "bullish" | "neutral" | "bearish";

/** Both are real, selectable providers as of Phase 6 — see `providers/openai-provider.ts` for what's actually implemented on the openai side. */
export type AiProviderName = "deterministic" | "openai";

/**
 * The one standard shape every AI operation returns, whether the analysis
 * target is a single asset or a whole portfolio — matches the domain model
 * this phase was asked to standardize on. `provider`/`model`/
 * `sourceDataTimestamp` exist so a result can always be traced back to
 * *what* produced it and *when the underlying data was as-of*, without the
 * UI needing to know or care which provider that was.
 *
 * Phase 6 added `catalysts`/`relatedAssets` alongside the original Phase-4
 * fields, same "always an array, never invented, empty when there's nothing
 * real to report" discipline already established by Ask Wavjor's
 * `AiChatResponse`. Every provider's output — deterministic or openai — is
 * validated against `response-schema.ts`'s `aiAnalysisResultSchema` in
 * `service.ts` before a caller ever sees it.
 */
export type AiAnalysisResult = {
  sentiment: AiSentiment;
  /** 0-100 */
  confidence: number;
  /** 0-100 — for asset analysis this mirrors `confidence` (same deterministic scoring formula); for portfolio analysis this is the real portfolio health score. */
  score: number;
  summary: string;
  keyFactors: string[];
  risks: string[];
  /** Near-term factors that could plausibly affect performance going forward (e.g. an upcoming catalyst implied by the supplied data) — distinct from `keyFactors` (current-state facts) and `risks` (what could go wrong). Empty when the supplied input doesn't suggest anything forward-looking; never fabricated. */
  catalysts: string[];
  /** Ticker symbols the analysis actually referenced beyond its primary subject — must come from the supplied input, never invented. Empty when nothing else was referenced. */
  relatedAssets: string[];
  momentum: string;
  generatedAt: string;
  provider: AiProviderName;
  model: string | null;
  sourceDataTimestamp: string;
};

export type AssetAnalysisInput = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  currency: "USD" | "TRY";
  volume: number | null;
  peRatio: number | null;
  revenueGrowth: number | null;
  profitMargin: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  revenue: number | null;
  netIncome: number | null;
};

/** Reuses the app's existing holding shape (already carries `totalValue`/`totalReturn`) rather than inventing a parallel one — callers already have this from `useLivePortfolio()`/`usePortfolioStore`. */
export type PortfolioAnalysisInput = {
  holdings: PortfolioHolding[];
  cashBalance: number;
  exchangeRates?: Record<string, number>;
};

/**
 * Personal Intelligence V2's result shape — deliberately NOT
 * `AiAnalysisResult`. That type's sentiment/confidence/score/keyFactors/
 * risks/momentum fields fit scoring a single asset or portfolio; a Personal
 * Intelligence explanation isn't a score, it's prose reasoning over facts
 * `PersonalIntelligenceContext` already carries. No numeric field is
 * included here on purpose — an "AI confidence"/"AI score" on this result
 * would invite treating the model's output as a new fact, when its only
 * job is to explain facts the deterministic layer already produced.
 */
export type AiExplanation = {
  /** Prose only — never a number, never a field the UI would treat as authoritative over V1's own data. */
  explanation: string;
  generatedAt: string;
  provider: AiProviderName;
  model: string | null;
};

/**
 * Ask Wavjor (Personal Intelligence V2 Phase 4-5) — one chat turn's
 * structured response. Deliberately not `AiExplanation`: a chat answer is a
 * response to a specific, user-authored `question` (untrusted input) and
 * carries a `confidence` field an explanation never had, while an
 * explanation has no question to answer — keeping them distinct types means
 * evolving one never has to touch the other's contract or callers.
 *
 * Phase 5 made this structured (`keyPoints`/`relatedAssets`/`warnings`/
 * `confidence` alongside the original `answer`) so the UI can render a
 * consistent shape regardless of which `AiProviderName` produced it — see
 * `features/ai-analysis/response-schema.ts`'s `aiChatResponseSchema`, which
 * every provider's output is validated against in `service.ts` before this
 * type is ever handed to a caller. `relatedAssets` is a list of ticker
 * symbols the answer actually referenced (never invented — always traceable
 * back to a symbol present in the `PersonalIntelligenceContext` that was
 * supplied), not a recommendation to trade them.
 */
export type AiChatResponse = {
  answer: string;
  /** Short supporting bullet points, already covered by `answer` — the UI only renders these as a separate list when there's more than one. */
  keyPoints: string[];
  /** Ticker symbols the answer referenced — must come from the supplied context, never invented. */
  relatedAssets: string[];
  /** Safety/scope caveats (e.g. "not financial advice") — always non-empty; every chat turn carries at least one. */
  warnings: string[];
  /** 0-100 — how well the supplied context actually supports this answer, not a market-direction confidence or a promise of accuracy. */
  confidence: number;
  generatedAt: string;
  provider: AiProviderName;
  model: string | null;
};

/**
 * AI Explain (Phase 6) — "what does this metric mean, and why does it
 * matter?" for a single already-displayed Wavjor metric (P/E, diversification
 * index, debt/equity, etc.). Deliberately minimal and metric-scoped, not a
 * second `PersonalIntelligenceContext`: the caller (a UI component sitting
 * right next to the metric it already renders) already has the one value
 * that matters, and handing the model an entire portfolio/watchlist context
 * to explain a single ratio would be exactly the "send AI more than it needs"
 * this app's context-building discipline exists to avoid.
 */
export type AiMetricExplainInput = {
  /** Machine-readable key (e.g. "pe_ratio", "diversification_index") — lets a provider distinguish metrics without parsing `metricLabel`. */
  metricKey: string;
  /** Human label as already shown in the UI, e.g. "P/E Ratio". */
  metricLabel: string;
  /** The metric's current value, already formatted exactly as displayed (e.g. "24.3", "62/100", "—") — never a raw number the model would have to guess units/formatting for. */
  metricValue: string;
  /** What the metric belongs to, e.g. "AAPL" or "your portfolio" — grounds the explanation without a full context object. */
  subject: string;
  /** Optional minimal extra already-computed facts (e.g. a related ratio, a category) — same "only what's needed" discipline as `PersonalIntelligenceContext`; never required, never fetched by the provider itself. */
  additionalContext?: Record<string, string>;
};

/**
 * Deliberately not `AiAnalysisResult` (no sentiment/score — a metric
 * definition isn't a scored opinion) and not `AiExplanation` (that type has
 * no notion of "why it matters for this specific value" separate from a
 * general explanation). `whyItMatters` is allowed to be an empty string when
 * `metricValue`/`additionalContext` don't support saying anything beyond the
 * metric's plain definition — an empty string here is honest, not a bug.
 */
export type AiMetricExplanation = {
  /** Plain-language definition of the metric itself. */
  explanation: string;
  /** How to interpret *this* value, grounded only in `metricValue`/`additionalContext` — "" if there's nothing beyond the definition to add. */
  whyItMatters: string;
  generatedAt: string;
  provider: AiProviderName;
  model: string | null;
};

/**
 * Wavjor Intelligence Engine's AI Interpreter (section 27) — a story's
 * headline/summary/evidence, already entirely deterministic
 * (`features/intelligence-engine/`), handed to a provider for prose
 * explanation only. Deliberately a self-contained plain shape (mirrors
 * `AiMetricExplainInput`'s own doc comment) rather than importing
 * `IntelligenceStory`/`SignalEvidence` from `features/intelligence-engine/
 * types.ts` — this module stays a leaf layer other features depend on, not
 * the reverse.
 */
export type IntelligenceStoryEvidence = {
  metric: string;
  value: string;
  unit: string | null;
  source: string;
  timeframe: string | null;
};

export type IntelligenceStoryExplainInput = {
  headline: string;
  summary: string;
  evidence: IntelligenceStoryEvidence[];
  priorityBand: "HIGH" | "MEDIUM" | "LOW";
};

/**
 * Wavjor Intelligence Brain (Phase 1 + Phase 1.5) explainer input — mirrors
 * `IntelligenceStoryExplainInput`'s own "self-contained leaf shape" doc
 * comment above (deliberately not importing `RankedFinding`/`BrainFinding`
 * from `features/intelligence-engine/brain/types.ts`), extended with `kind`
 * so a single explainer method can cover all three Brain output shapes: a
 * plain story, a compound finding (>=2 reinforcing signals), or a conflict
 * finding (two genuinely opposing signals). For `kind: "conflict"`,
 * `summary` already states both sides in prose (see
 * `brain/shared.ts`'s `buildConflictFinding`, which requires this of every
 * caller) — there is no separate sideA/sideB field here because the
 * explainer's job is to work from that same real summary, never to invent a
 * structured breakdown the deterministic layer didn't already produce.
 */
export type BrainFindingKind = "story" | "compound" | "conflict";

export type BrainFindingExplainInput = {
  kind: BrainFindingKind;
  headline: string;
  summary: string;
  evidence: IntelligenceStoryEvidence[];
  confidence: number;
  priorityBand: "HIGH" | "MEDIUM" | "LOW";
};

/**
 * Research Engine (Phase 2C.3) AI Research Presenter input — mirrors
 * `BrainFindingExplainInput`'s own "self-contained leaf shape" doc comment:
 * deliberately NOT importing `ResearchResult`/`Contradiction`/
 * `ResearchHypothesis` from `features/research-engine/types.ts`, so this
 * module stays a leaf layer the Research Engine depends on, never the
 * reverse. A caller (the intelligence detail drawer) builds this from an
 * already-computed `ResearchResult` it already has — this type carries no
 * evidence item, no raw connector payload, no evidence id — only the
 * compressed counts/prose/labels a presenter needs to produce readable
 * prose, exactly the "pass only compressed structured summaries, never the
 * full evidence store" discipline the Research Engine integration requires.
 */
export type ResearchExplainContradictionSummary = {
  kind: string;
  description: string;
};

export type ResearchExplainHypothesisSummary = {
  statement: string;
  status: string;
  confidence: number;
};

export type ResearchExplainInput = {
  question: string;
  status: "COMPLETED" | "PARTIAL" | "INSUFFICIENT_EVIDENCE" | "CONFLICTING_EVIDENCE" | "FAILED";
  /** The Research Engine's own deterministic, template-built prose (`ResearchResult.evidenceSummary`) — never re-derived here, only explained further. */
  evidenceSummary: string;
  confidenceTier: "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";
  sourceCount: number;
  independentSourceCount: number;
  contradictions: ResearchExplainContradictionSummary[];
  hypotheses: ResearchExplainHypothesisSummary[];
  missingEvidenceTypes: string[];
};

/**
 * Reasoning Engine (Phase 4C) AI Reasoning Presenter input — mirrors
 * `ResearchExplainInput`'s own "self-contained leaf shape" doc comment:
 * deliberately NOT importing `ReasoningResult`/`ReasoningConclusion`/
 * `ReasoningScenario` from `features/reasoning-engine/types.ts`, so this
 * module stays a leaf layer the Reasoning Engine depends on, never the
 * reverse. A caller (`ReasoningPanel`) builds this from an already-computed
 * `ReasoningResult` it already has — this type carries no evidence id, no
 * memory summary, no cache fingerprint — only the compressed statements/
 * labels a presenter needs to produce readable prose.
 */
export type ReasoningExplainConclusionSummary = {
  statement: string;
  causalLanguageTier:
    | "CAUSED_BY"
    | "LIKELY_CONTRIBUTED_TO"
    | "CONSISTENT_WITH"
    | "MAY_BE_RELATED_TO"
    | "INSUFFICIENT_EVIDENCE";
  status: "SUPPORTED" | "PLAUSIBLE" | "COMPETING" | "WEAK" | "REJECTED" | "UNRESOLVED";
};

export type ReasoningExplainScenarioSummary = {
  kind: "BASE" | "UPSIDE" | "DOWNSIDE" | "UNRESOLVED";
  conditions: string[];
  userImpact: "LOW" | "MODERATE" | "HIGH";
};

export type ReasoningExplainInput = {
  headline: string;
  status:
    | "COMPLETED"
    | "PARTIAL"
    | "INSUFFICIENT_EVIDENCE"
    | "CONFLICTING_EVIDENCE"
    | "NO_REASONING_NEEDED"
    | "FAILED"
    | "EXPIRED"
    | "CANCELLED";
  /** `null` when there is no single supported conclusion — the presenter must state this honestly, never invent one. */
  primaryConclusion: ReasoningExplainConclusionSummary | null;
  alternativeConclusions: ReasoningExplainConclusionSummary[];
  unresolvedQuestions: string[];
  scenarios: ReasoningExplainScenarioSummary[];
  confidenceTier: "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";
  uncertaintyLevel: "LOW" | "MODERATE" | "HIGH" | "SEVERE";
  uncertaintyReasons: string[];
  timeHorizon: "IMMEDIATE" | "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM";
  missingEvidenceTypes: string[];
  nextConsideration: { headline: string; rationale: string } | null;
  /** `null` when the Reasoning Engine didn't flag a need for more research. */
  researchNeeded: { reason: string } | null;
};

/**
 * UI never calls a provider directly — only `features/ai-analysis/service.ts`
 * does, so swapping which provider is active (`AI_PROVIDER` env var) never
 * touches a single component.
 */
export interface AiProvider {
  readonly name: AiProviderName;
  analyzeAsset(input: AssetAnalysisInput): Promise<AiAnalysisResult>;
  analyzePortfolio(input: PortfolioAnalysisInput): Promise<AiAnalysisResult>;
  /**
   * Personal Intelligence V2 ("UNDERSTAND"). Takes the already-built
   * `PersonalIntelligenceContext` (`features/personal-intelligence/
   * context-builder.ts`) and explains it — never fetches portfolio/
   * watchlist/news/quote data itself, never recomputes a V1 fact.
   */
  explainPersonalIntelligence(context: PersonalIntelligenceContext): Promise<AiExplanation>;
  /**
   * Ask Wavjor (Phase 4-5). Same controlled-context principle as
   * `explainPersonalIntelligence`, plus a user-authored `question` — this
   * interface has no "raw prompt" concept; a real implementation must keep
   * system instructions, `context`, and `question` as three separate,
   * never-concatenated-together inputs (see `providers/openai-provider.ts`'s
   * doc comment). Never fetches data itself, never receives conversation
   * history — persistence/history is `features/ai-chat/`'s concern, not
   * this interface's.
   */
  chatPersonalIntelligence(
    context: PersonalIntelligenceContext,
    question: string,
  ): Promise<AiChatResponse>;
  /** AI Explain (Phase 6) — see `AiMetricExplainInput`'s own doc comment. */
  explainMetric(input: AiMetricExplainInput): Promise<AiMetricExplanation>;
  /**
   * Wavjor Intelligence Engine (section 27) — explains ONE already-built
   * `IntelligenceStory`. Reuses `AiExplanation` as its return type (prose
   * only, same "never a number the UI would treat as authoritative"
   * discipline) rather than inventing a fourth near-identical shape. Must
   * never introduce a metric/number/confidence/priority not already present
   * in `input` — the deterministic engine remains the sole source of truth
   * for all of those.
   */
  explainIntelligenceStory(input: IntelligenceStoryExplainInput): Promise<AiExplanation>;
  /**
   * Wavjor Intelligence Brain (Phase 1 + Phase 1.5) explainer — explains ONE
   * already-selected, already-ranked Brain finding (`kind: "story"`,
   * `"compound"`, or `"conflict"`). Same `AiExplanation`-only, no-new-fact
   * discipline as `explainIntelligenceStory`. For `kind: "conflict"`, a real
   * implementation must explain both sides the supplied `summary` already
   * describes and be explicit about the genuine uncertainty a contradiction
   * represents — it must never resolve which side is "correct" and must
   * never output a BUY/SELL/STRONG_BUY/STRONG_SELL instruction.
   */
  explainBrainFinding(input: BrainFindingExplainInput): Promise<AiExplanation>;
  /**
   * Research Engine (Phase 2C.3) AI Research Presenter — explains ONE
   * already-computed `ResearchResult`, reusing `AiExplanation` as its return
   * type (prose only, same no-new-fact discipline as
   * `explainIntelligenceStory`/`explainBrainFinding`). This is the ONLY
   * legitimate way an AI model touches a research result: it may only ever
   * produce prose alongside the deterministic result, never a replacement
   * for any of `status`/`confidence`/`sourceCount`/`independentSourceCount`/
   * `contradictions`/`hypotheses` — those remain exactly what the Research
   * Engine computed, always rendered from the real `ResearchResult`, never
   * from this method's output. A real implementation must never invent a
   * number, a source, a causal claim, or a BUY/SELL/STRONG_BUY/STRONG_SELL
   * instruction beyond what `input` already states.
   */
  explainResearchResult(input: ResearchExplainInput): Promise<AiExplanation>;
  /**
   * Reasoning Engine (Phase 4C) AI Reasoning Presenter — explains ONE
   * already-computed, already-cached `ReasoningResult`, reusing
   * `AiExplanation` as its return type (prose only, same no-new-fact
   * discipline as `explainResearchResult`). User-triggered only — never
   * called automatically on Dashboard load, drawer open, or Reasoning
   * completion. This is the ONLY legitimate way an AI model touches a
   * reasoning result: it may only ever produce prose alongside the
   * deterministic result, and a real implementation must NEVER change
   * `status`/confidence/causal language, strengthen causal language beyond
   * what `causalLanguageTier` already states, remove or resolve a
   * contradiction/competing explanation, invent evidence or a scenario not
   * present in `input`, alter `nextConsideration`, or output a BUY/SELL/
   * STRONG_BUY/STRONG_SELL instruction. Competing `alternativeConclusions`
   * must be presented as genuinely competing, never resolved to a single
   * winner the deterministic layer itself didn't already pick.
   */
  explainReasoningResult(input: ReasoningExplainInput): Promise<AiExplanation>;
}

/**
 * Deliberately not a database column and not baked into `AiAnalysisResult`
 * — wording depends on which provider actually produced the result, so it's
 * derived at render time from `result.provider` instead of stored/duplicated.
 */
export function getAiDisclaimer(provider: AiProviderName): string {
  if (provider === "openai") {
    return "AI-generated analysis — informational purposes only, not financial advice.";
  }
  return "Data-driven analysis based on real market data — not generated by an external AI model. Not financial advice.";
}

/**
 * Personal Intelligence V2 ("UNDERSTAND") — Phase 1 types only. These
 * describe the AI-safe contract `features/personal-intelligence/
 * context-builder.ts` produces from Personal Intelligence V1's already-
 * computed output; no `AiProvider` method consumes this yet (that's Phase
 * 2, not implemented). Reuses V1's own domain types directly
 * (`PortfolioMover`/`ConcentrationInsight`/`PortfolioRiskObservation`/
 * `WatchlistMover`/`WatchlistChange`/`PersonalSummaryItem`) wherever a
 * field-for-field match already exists, rather than restating identical
 * shapes — `PersonalContextNewsItem` is the one deliberate exception,
 * trimmed down from `PersonalMarketInsight` (drops `id`/`url`/`category`/
 * `isPortfolioHolding`/`isWatchlisted`) purely for context compactness.
 */

export type PersonalContextPortfolioOverview = {
  healthScore: number;
  healthLevel: PortfolioHealthLevel;
  diversificationIndex: number;
  riskRating: RiskLevel;
};

export type PersonalContextPortfolio = {
  overview: PersonalContextPortfolioOverview;
  topContributors: PortfolioMover[];
  topDetractors: PortfolioMover[];
  concentration: ConcentrationInsight[];
  riskObservations: PortfolioRiskObservation[];
};

export type PersonalContextWatchlist = {
  positiveMovers: WatchlistMover[];
  negativeMovers: WatchlistMover[];
  recentChanges: WatchlistChange[];
};

/**
 * Section 29 — "Dashboard and Ask Wavjor must not calculate different
 * versions of the user's portfolio intelligence." A compact, self-contained
 * summary of a real `IntelligenceStory` (`features/intelligence-engine/
 * types.ts`) — deliberately not importing that type directly, same "stay a
 * leaf layer" reasoning as `IntelligenceStoryExplainInput` above. Populated
 * by the two callers that build a `PersonalIntelligenceContext` for an AI
 * call (`features/ai-chat/actions.ts`, `features/personal-intelligence/
 * actions.ts`'s briefing action), never by `buildPersonalIntelligenceContext()`
 * itself (that would create a circular module dependency between
 * `personal-intelligence` and `intelligence-engine`).
 */
export type PersonalContextIntelligenceStory = {
  headline: string;
  summary: string;
  priorityBand: "HIGH" | "MEDIUM" | "LOW";
  direction: "positive" | "negative" | "neutral";
};

/**
 * A compressed summary of ONE Brain (Phase 1 + Phase 1.5) compound or
 * conflict finding — deliberately narrower than `PersonalContextIntelligenceStory`
 * (plain stories are already covered by `intelligenceStories` below; this
 * type only exists for the two Brain-only finding shapes). Populated by
 * `intelligence-engine/service.ts`'s `buildIntelligenceContextSummaries()`
 * from the exact same `buildWavjorIntelligenceContext()` call that already
 * produces `intelligenceStories` — never a second Intelligence Engine/Brain
 * run. Deliberately NOT the full `CompoundFinding`/`ConflictFinding`/
 * `BrainOutput.evidenceGraph` — no signalIds, no raw evidence array, no
 * decisions/reasoning/research requests — just enough prose for an
 * `AiProvider` to ground an answer in a real relationship/contradiction
 * Wavjor detected.
 */
export type PersonalContextBrainFindingKind = "compound" | "conflict";

export type PersonalContextBrainFinding = {
  kind: PersonalContextBrainFindingKind;
  headline: string;
  summary: string;
  priorityBand: "HIGH" | "MEDIUM" | "LOW";
  confidence: number;
};

/**
 * A compressed summary of the Brain's own single selected Next Consideration
 * (`NextConsiderationCandidate`) — headline/rationale/category only.
 * Deliberately drops `sourceFindingIds`/`evidenceIds`/`personalRelevance`/
 * `urgency`/`confidence`/`expiresAt`/`forbiddenActions`: an `AiProvider`
 * needs the content to reason over, not the pipeline's own bookkeeping
 * fields, and every system prompt that receives this already independently
 * forbids BUY/SELL-style output — `forbiddenActions` is a structural
 * guarantee of the Brain's own type, not something that needs to travel with
 * the content to remain enforced.
 */
export type PersonalContextNextConsideration = {
  category: string;
  headline: string;
  rationale: string;
};

/**
 * Phase 2C.3 — a compressed summary of ONE already-completed Research
 * Engine result (`features/research-engine/types.ts`'s `ResearchResult`),
 * deliberately not that type itself: no evidence item, no evidence id, no
 * raw connector payload — the "compressed structured summaries only, never
 * the full evidence store" discipline the Research Engine integration
 * requires. Populated by `intelligence-engine/service.ts`'s
 * `buildIntelligenceContextSummaries()` from whatever the Research Engine's
 * own cache (`research-engine/service.ts`'s `peekCachedResearchResult()`)
 * already has for a `researchRequired` finding — this NEVER starts a new
 * research run itself (no second research pipeline; research is only ever
 * started by an explicit user action elsewhere, `startResearchForFindingAction()`).
 * A finding with no cached result yet simply has no entry here.
 */
export type PersonalContextResearchFinding = {
  findingId: string;
  question: string;
  status: "COMPLETED" | "PARTIAL" | "INSUFFICIENT_EVIDENCE" | "CONFLICTING_EVIDENCE" | "FAILED";
  confidenceTier: "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";
  evidenceSummary: string;
  sourceCount: number;
  independentSourceCount: number;
  contradictionCount: number;
  hypothesisCount: number;
};

/**
 * Phase 4C — a compressed summary of ONE already-cached Reasoning Engine
 * result (`features/reasoning-engine/types.ts`'s `ReasoningResult`),
 * deliberately not that type itself: no evidence id, no memory summary, no
 * cache fingerprint/deterministicVersion — same "compressed structured
 * summaries only" discipline as `PersonalContextResearchFinding`.
 * `alternativeConclusions` is capped to 2 (never the full list a drawer
 * might show) so Ask Wavjor's context stays bounded regardless of how many
 * competing hypotheses the Reasoning Engine actually produced. Populated by
 * `intelligence-engine/service.ts`'s `buildIntelligenceContextSummaries()`
 * from whatever the Reasoning Engine's own cache
 * (`reasoning-engine/availability.ts`'s `peekReasoningResultFromContext()`)
 * already has for a `reasoningRequired` finding — this NEVER starts a new
 * reasoning run itself (no second reasoning pipeline; reasoning is only ever
 * started by an explicit user action elsewhere,
 * `startReasoningForFindingAction()`). A finding with no cached result yet
 * simply has no entry here — Ask Wavjor continues exactly as before for it.
 */
export type PersonalContextReasoningFinding = {
  findingId: string;
  status:
    | "COMPLETED"
    | "PARTIAL"
    | "INSUFFICIENT_EVIDENCE"
    | "CONFLICTING_EVIDENCE"
    | "NO_REASONING_NEEDED"
    | "FAILED"
    | "EXPIRED"
    | "CANCELLED";
  /** `null` when there is no single supported conclusion — never fabricated to fill this field. */
  primaryConclusion: string | null;
  /** Capped to 2 — see this type's own doc comment. */
  alternativeConclusions: string[];
  confidenceTier: "HIGH" | "MODERATE" | "LOW" | "INSUFFICIENT";
  uncertaintyLevel: "LOW" | "MODERATE" | "HIGH" | "SEVERE";
  timeHorizon: "IMMEDIATE" | "SHORT_TERM" | "MEDIUM_TERM" | "LONG_TERM";
  nextConsideration: { headline: string; rationale: string } | null;
};

export type PersonalContextNewsItem = {
  symbol: string;
  headline: string;
  source: string;
  publishedAt: string;
  relevance: PersonalRelevance;
  relevanceReason: string;
};

/**
 * Phase 5I — a compressed, ALREADY-TRANSLATED summary of ONE Intelligence
 * Fusion situation (`features/intelligence-fusion/types.ts`'s
 * `FusedSituation`), deliberately not that type itself: no subjectKey, no
 * evidence refIds, no enum vocabulary (`COMPANY_SPECIFIC`/`DIRECTION_MISMATCH`/
 * `researchNeed` never appear — every field is plain language a provider can
 * quote safely), and no raw fact arrays — the same "compressed structured
 * summaries only" leaf-layer discipline as `PersonalContextResearchFinding`.
 * Populated exclusively by `features/ai-chat/intelligence-context.ts`'s
 * deterministic adapter (bounded, ranked, translated — zero LLM involvement)
 * from the SAME single engine run that already produced `intelligenceStories`;
 * never a second Intelligence Engine/Fusion build.
 *
 * Causality discipline travels inside the data: when an event merely
 * CO-OCCURS with a move, `cautions` carries the explicit
 * "evidence does not establish that it caused the move" sentence — a
 * provider repeating the supplied fields verbatim is already honest.
 */
export type PersonalContextSituation = {
  /** Plain subject label — "AAPL", "Technology sector", "the broader market", "inflation (CPI, year over year)". */
  subject: string;
  /** Ticker symbols this situation concerns — same never-invented rule as `relatedAssets`. */
  relatedSymbols: string[];
  kind: "asset-event" | "asset-move" | "sector-move" | "market-move" | "macro-shift";
  /** Deterministic plain-language fact lines translated from already-computed intelligence — a provider may quote/organize them, never alter their numbers. */
  facts: string[];
  /** Plain-language company-vs-sector-vs-market scope sentence, already translated from the deterministic classification — `null` when scope is genuinely unknown (never guessed). */
  scope: string | null;
  tone: "positive" | "negative" | "mixed" | "unclear";
  /** Objective importance band — computed with zero personal input upstream; personal connection lives ONLY in `personalNote`. */
  importance: "HIGH" | "MEDIUM" | "LOW";
  /** Deterministic 0-100 from the intelligence layer — authoritative; a provider communicates it, never replaces it with its own. */
  confidence: number;
  /** e.g. "You hold AAPL — about 22% of your portfolio." — relevance only, never a reason the situation itself is more severe. `null` when not personally connected. */
  personalNote: string | null;
  /** Causality/uncertainty/sample-data caveats, plain language — material ones must be reflected in an answer that relies on this situation. */
  cautions: string[];
  /** Non-null when a USER-STARTED Research run could help — informational only; nothing here ever triggers Research. */
  researchSuggestion: string | null;
  /** "live" = verified data only; "sample" = illustrative/simulated data (must never be presented as verified news/live facts); "mixed". */
  dataState: "live" | "sample" | "mixed";
  /**
   * Ask hotfix — `dataState` alone can't tell a trust guard whether the
   * simulated part is event/news evidence specifically, or unrelated
   * simulated price/market data; a pure price situation with simulated
   * quotes must not trigger a news-disclosure warning. Scoped to only the
   * situation's `event`-family evidence: "none" when it carries no event
   * evidence at all, "live"/"sample"/"mixed" mirror `dataState`'s semantics
   * but computed over event evidence alone. See `ai-chat/trust-guard.ts`.
   */
  eventDataState: "none" | "live" | "sample" | "mixed";
};

/**
 * The one AI-safe contract this app will ever hand to a future `AiProvider`
 * method for "explain my Personal Intelligence" operations — built
 * exclusively by `buildPersonalIntelligenceContext()`
 * (`features/personal-intelligence/context-builder.ts`) from already-
 * computed V1 output (`getPortfolioIntelligence`/`getWatchlistIntelligence`/
 * `getPersonalMarketInsights`/`getPersonalSummary`). Every field here is a
 * real, already-computed fact or an already-deterministically-derived
 * observation — nothing is invented at this layer, and this type itself
 * carries no AI output (no score, no sentiment, no forecast).
 *
 * `portfolio`/`watchlist` are nullable, not empty-but-present objects: a
 * user with no holdings or no watchlist symbols gets `null` here, never a
 * degenerate all-zero block that could be mistaken for a real (if boring)
 * portfolio/watchlist.
 *
 * Deliberately excludes any user-identifying field (no id/email/name) —
 * identity is never carried inside the context payload itself; whatever
 * calls the context builder is responsible for scoping its inputs to one
 * `resolveSession()`-resolved user, matching every other Personal
 * Intelligence/alerts server operation in this app.
 */
export type PersonalIntelligenceContext = {
  portfolio: PersonalContextPortfolio | null;
  watchlist: PersonalContextWatchlist | null;
  /** Personally-relevant news only (already filtered/ranked by `getPersonalMarketInsights`) — never the generic market feed. */
  news: PersonalContextNewsItem[];
  /** The same deterministically-prioritized items `PersonalSummaryCard` renders — `priority` preserved so a future AI explanation can reference "your #1 signal" without re-deriving order. */
  summary: PersonalSummaryItem[];
  /** The Wavjor Intelligence Engine's real top stories (section 29) — optional/absent for callers that haven't wired it in yet (e.g. if the engine call fails, callers degrade to omitting this rather than blocking the whole context). Never re-derived or duplicated by the AI layer itself. */
  intelligenceStories?: PersonalContextIntelligenceStory[];
  /** The Brain's (Phase 1 + Phase 1.5) top compound/conflict findings, compressed — see `PersonalContextBrainFinding`'s own doc comment. Optional/absent when the Brain didn't run or produced nothing above the primary-display bar; never a reason to block the rest of the context. */
  brainFindings?: PersonalContextBrainFinding[];
  /** The Brain's own single selected Next Consideration, compressed — `null` when the Brain ran but found nothing to consider at all (an empty `ranked` set), `undefined` when the Brain didn't run. Both are honest "nothing here" states, never conflated with a real candidate. */
  nextConsideration?: PersonalContextNextConsideration | null;
  /** Phase 2C.3 — compressed Research Engine results already cached for this user's eligible findings, see `PersonalContextResearchFinding`'s own doc comment. Optional/absent when the Brain didn't run, or empty when the Brain ran but nothing has been researched yet — never a reason to block the rest of the context, and never itself a trigger for a new research run. */
  researchFindings?: PersonalContextResearchFinding[];
  /** Phase 4C — compressed Reasoning Engine results already cached for this user's eligible findings, see `PersonalContextReasoningFinding`'s own doc comment. Optional/absent when the Brain didn't run, or empty when the Brain ran but nothing has been reasoned about yet — never a reason to block the rest of the context, and never itself a trigger for a new reasoning run. */
  reasoningFindings?: PersonalContextReasoningFinding[];
  /**
   * Phase 3C Sprint 2 — bounded, deterministic sentences from the Memory
   * Engine's own `CompressedMemoryContext` (`features/memory-engine/
   * context.ts`'s `compressMemoryContext()`), e.g. "This has appeared 3
   * times recently (worsening)." or "Related research already exists."
   * Deliberately plain strings, never a `MemoryRecord`/subjectKey/internal
   * id — this is the only Memory Engine data an `AiProvider` (or the
   * deterministic provider's own template answers) is ever handed.
   * Optional/absent when the Memory Engine read failed or found nothing;
   * never a reason to block the rest of the context.
   */
  memoryContext?: string[];
  /**
   * Phase 5I — the top cross-domain intelligence situations selected and
   * translated for THIS question by `features/ai-chat/intelligence-context.ts`'s
   * deterministic adapter (bounded to its own caps, ranked queried-asset
   * first) — see `PersonalContextSituation`'s own doc comment. Optional/
   * absent for callers that don't wire Fusion in (the briefing path) and
   * when Fusion was unavailable upstream — never a reason to block the rest
   * of the context.
   */
  situations?: PersonalContextSituation[];
  /**
   * Phase 5I — explicit, deterministic honesty constraints about what this
   * context does NOT contain (e.g. no verified live news, no current macro
   * figures), phrased as directives a provider must obey — the structural
   * defense against a model silently filling data gaps from its general
   * knowledge. Optional/absent when a caller doesn't compute them.
   */
  dataLimitations?: string[];
  generatedAt: string;
};
