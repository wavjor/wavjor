import "server-only";
import { serverEnv } from "@/lib/env.server";
import { OPENAI_DEFAULT_MODEL } from "@/lib/openai-client";
import { deterministicProvider } from "@/features/ai-analysis/providers/deterministic-provider";
import { openAiProvider } from "@/features/ai-analysis/providers/openai-provider";
import {
  aiAnalysisResultSchema,
  aiChatResponseSchema,
  aiExplanationSchema,
  aiMetricExplanationSchema,
} from "@/features/ai-analysis/response-schema";
import type {
  AiAnalysisResult,
  AiChatResponse,
  AiExplanation,
  AiMetricExplainInput,
  AiMetricExplanation,
  AiProvider,
  AiProviderName,
  AssetAnalysisInput,
  BrainFindingExplainInput,
  IntelligenceStoryExplainInput,
  PersonalIntelligenceContext,
  PortfolioAnalysisInput,
  ReasoningExplainInput,
  ResearchExplainInput,
} from "@/features/ai-analysis/types";

/**
 * Shared validation helper (Phase 6) — every `analyze*`/`explain*` function
 * below runs its provider's raw result through this before caching or
 * returning it, same enforcement-point discipline `chatPersonalIntelligence`
 * already established in Phase 5. A malformed result (a bug in the
 * deterministic provider, or an OpenAI response that slipped past its own
 * schema-strict request) throws a short, safe error instead of ever being
 * cached or handed to a caller — nothing malformed is ever memoized.
 */
function validateOrThrow<T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T; error?: unknown } },
  raw: unknown,
  label: string,
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    console.error(
      `[ai-analysis/service] ${label}: provider returned an invalid shape`,
      parsed.error,
    );
    throw new Error("Ask Wavjor's AI provider returned an unexpected response.");
  }
  return parsed.data as T;
}

/**
 * The single entry point every caller (Asset Detail's page, the Dashboard/
 * Portfolio AI actions) goes through — none of them import a provider
 * directly, so which one is active is entirely decided by `AI_PROVIDER`.
 */
function getProvider(): AiProvider {
  return serverEnv.AI_PROVIDER === "openai" ? openAiProvider : deterministicProvider;
}

/**
 * Not for cost control today (the deterministic provider is free, pure
 * math) — this exists so the *same input → cached result* behavior this
 * phase was asked to build is already in place before a real OpenAI
 * provider (where every call has a dollar cost) lands. Keyed by the input
 * itself, so a genuinely different price/holding set always recomputes.
 */
const ASSET_CACHE_TTL_MS = 120_000;
const assetCache = new Map<string, { result: AiAnalysisResult; expiresAt: number }>();

export async function analyzeAsset(input: AssetAnalysisInput): Promise<AiAnalysisResult> {
  const cacheKey = `${input.symbol}:${input.price}:${input.changePercent}`;
  const cached = assetCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().analyzeAsset(input);
  const result = validateOrThrow<AiAnalysisResult>(aiAnalysisResultSchema, raw, "analyzeAsset");
  assetCache.set(cacheKey, { result, expiresAt: Date.now() + ASSET_CACHE_TTL_MS });
  return result;
}

const PORTFOLIO_CACHE_TTL_MS = 60_000;
const portfolioCache = new Map<string, { result: AiAnalysisResult; expiresAt: number }>();

/** `userId` is part of the cache key even though the deterministic provider has no notion of "user" — a shared in-memory cache must never let one user's analysis be served from another's entry, even coincidentally. */
export async function analyzePortfolio(
  userId: string,
  input: PortfolioAnalysisInput,
): Promise<AiAnalysisResult> {
  const holdingsFingerprint = input.holdings
    .map((holding) => `${holding.symbol}:${holding.shares}:${holding.currentPrice}`)
    .join(",");
  const cacheKey = `${userId}:${holdingsFingerprint}:${input.cashBalance}`;

  const cached = portfolioCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().analyzePortfolio(input);
  const result = validateOrThrow<AiAnalysisResult>(aiAnalysisResultSchema, raw, "analyzePortfolio");
  portfolioCache.set(cacheKey, { result, expiresAt: Date.now() + PORTFOLIO_CACHE_TTL_MS });
  return result;
}

const PERSONAL_EXPLANATION_CACHE_TTL_MS = 60_000;
const personalExplanationCache = new Map<string, { result: AiExplanation; expiresAt: number }>();

/**
 * Unlike `analyzeAsset`/`analyzePortfolio`'s hand-picked field fingerprints,
 * `PersonalIntelligenceContext` is already capped/compact by construction
 * (`buildPersonalIntelligenceContext`), so a full serialization here is
 * cheap and — unlike a hand-picked subset of fields — can never silently
 * drift out of sync as the context's own shape evolves.
 */
function fingerprintPersonalIntelligenceContext(context: PersonalIntelligenceContext): string {
  return JSON.stringify(context);
}

/**
 * `userId` is a mandatory cache-key prefix, same reasoning as
 * `analyzePortfolio` above — without it, two different users who both
 * happen to have an empty/identical context (e.g. two brand-new accounts
 * with no holdings or watchlist symbols) could otherwise be served the
 * exact same cache entry. `userId` must come from the caller's own
 * `resolveSession()` result, never from `context` itself — this type
 * carries no identity field at all (see `PersonalIntelligenceContext`'s own
 * doc comment in `types.ts`).
 */
export async function explainPersonalIntelligence(
  userId: string,
  context: PersonalIntelligenceContext,
): Promise<AiExplanation> {
  const cacheKey = `${userId}:${fingerprintPersonalIntelligenceContext(context)}`;

  const cached = personalExplanationCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().explainPersonalIntelligence(context);
  const result = validateOrThrow<AiExplanation>(
    aiExplanationSchema,
    raw,
    "explainPersonalIntelligence",
  );
  personalExplanationCache.set(cacheKey, {
    result,
    expiresAt: Date.now() + PERSONAL_EXPLANATION_CACHE_TTL_MS,
  });
  return result;
}

/**
 * Ask Wavjor (Phase 4-5). Deliberately uncached, unlike every operation
 * above: each call answers a specific, likely-unique user question, so a
 * content-keyed cache would rarely hit — request-level abuse/repeat
 * prevention is the credit system's job (`features/ai-chat/credits.ts`),
 * not this function's. No `userId` parameter for the same reason: nothing
 * here is keyed per-user, so there's nothing for it to scope.
 *
 * Phase 5: this is the single enforcement point for `aiChatResponseSchema`
 * (`response-schema.ts`) — every provider's raw return value is validated
 * here before a caller ever sees it, so neither `chatPersonalIntelligenceAction`
 * nor `sendChatMessageAction` need their own copy of this check, and a
 * malformed result from either provider (a bug in the deterministic
 * provider, or an OpenAI response that slipped past its own schema-strict
 * request) surfaces as a thrown error rather than a fabricated/partial
 * value reaching the UI or being persisted. `sendChatMessageAction`'s
 * existing try/catch already refunds the user's credit on any thrown error
 * from this call, so validation failures here cost the user nothing.
 */
export async function chatPersonalIntelligence(
  context: PersonalIntelligenceContext,
  question: string,
): Promise<AiChatResponse> {
  const raw = await getProvider().chatPersonalIntelligence(context, question);
  const parsed = aiChatResponseSchema.safeParse(raw);
  if (!parsed.success) {
    console.error(
      "[ai-analysis/service] chatPersonalIntelligence: provider returned an invalid shape",
      parsed.error,
    );
    throw new Error("Ask Wavjor's AI provider returned an unexpected response.");
  }
  return parsed.data;
}

/** AI Explain (Phase 6) is free/ungated (same as Asset/Portfolio/Personal Intelligence — only Ask Wavjor chat is credit-gated), so this cache is the primary defense against repeat cost: a metric's definition rarely changes, so a long TTL is appropriate — much longer than the live-data caches above. */
const METRIC_EXPLAIN_CACHE_TTL_MS = 300_000;
const metricExplainCache = new Map<string, { result: AiMetricExplanation; expiresAt: number }>();

/**
 * AI Explain (Phase 6). No `userId` in the cache key — unlike portfolio/
 * personal-intelligence explanations, a metric explanation carries no
 * user-identifying data (`AiMetricExplainInput` is just a metric name/value/
 * subject, see its own doc comment), so two different users asking about
 * the same metric+value can safely share a cache entry.
 */
export async function explainMetric(input: AiMetricExplainInput): Promise<AiMetricExplanation> {
  const cacheKey = `${input.metricKey}:${input.metricValue}:${input.subject}:${JSON.stringify(input.additionalContext ?? {})}`;

  const cached = metricExplainCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().explainMetric(input);
  const result = validateOrThrow<AiMetricExplanation>(
    aiMetricExplanationSchema,
    raw,
    "explainMetric",
  );
  metricExplainCache.set(cacheKey, { result, expiresAt: Date.now() + METRIC_EXPLAIN_CACHE_TTL_MS });
  return result;
}

const INTELLIGENCE_STORY_CACHE_TTL_MS = 120_000;
const intelligenceStoryCache = new Map<string, { result: AiExplanation; expiresAt: number }>();

/**
 * Wavjor Intelligence Engine's AI Interpreter entry point (section 27).
 * Cache key is the story's own content (headline/summary/evidence), same
 * "same input -> cached result" reasoning as `analyzeAsset`/`analyzePortfolio`
 * above — a story's content only changes when the underlying facts do, so a
 * user re-opening the same story within the TTL never re-spends a real
 * OpenAI call.
 */
export async function explainIntelligenceStory(
  input: IntelligenceStoryExplainInput,
): Promise<AiExplanation> {
  const cacheKey = JSON.stringify(input);
  const cached = intelligenceStoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().explainIntelligenceStory(input);
  const result = validateOrThrow<AiExplanation>(
    aiExplanationSchema,
    raw,
    "explainIntelligenceStory",
  );
  intelligenceStoryCache.set(cacheKey, {
    result,
    expiresAt: Date.now() + INTELLIGENCE_STORY_CACHE_TTL_MS,
  });
  return result;
}

const BRAIN_FINDING_CACHE_TTL_MS = 120_000;
const brainFindingCache = new Map<string, { result: AiExplanation; expiresAt: number }>();

/**
 * Wavjor Intelligence Brain explainer entry point. Same cache-key-is-the-
 * content, same-TTL-tier reasoning as `explainIntelligenceStory` above — a
 * Brain finding's content only changes when the underlying signals do.
 */
export async function explainBrainFinding(input: BrainFindingExplainInput): Promise<AiExplanation> {
  const cacheKey = JSON.stringify(input);
  const cached = brainFindingCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().explainBrainFinding(input);
  const result = validateOrThrow<AiExplanation>(aiExplanationSchema, raw, "explainBrainFinding");
  brainFindingCache.set(cacheKey, { result, expiresAt: Date.now() + BRAIN_FINDING_CACHE_TTL_MS });
  return result;
}

const RESEARCH_RESULT_CACHE_TTL_MS = 120_000;
const researchResultCache = new Map<string, { result: AiExplanation; expiresAt: number }>();

/**
 * Research Engine (Phase 2C.3) AI Research Presenter entry point. Same
 * cache-key-is-the-content, same-TTL-tier reasoning as `explainBrainFinding`
 * above. Never called automatically — this is a user-triggered, optional
 * layer on top of an already-complete `ResearchResult`; the deterministic
 * `evidenceSummary`/`status`/`confidence`/`contradictions`/`hypotheses`
 * already fully describe the result without this function ever running.
 */
export async function explainResearchResult(input: ResearchExplainInput): Promise<AiExplanation> {
  const cacheKey = JSON.stringify(input);
  const cached = researchResultCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().explainResearchResult(input);
  const result = validateOrThrow<AiExplanation>(aiExplanationSchema, raw, "explainResearchResult");
  researchResultCache.set(cacheKey, {
    result,
    expiresAt: Date.now() + RESEARCH_RESULT_CACHE_TTL_MS,
  });
  return result;
}

const REASONING_RESULT_CACHE_TTL_MS = 120_000;
const reasoningResultCache = new Map<string, { result: AiExplanation; expiresAt: number }>();

/**
 * Reasoning Engine (Phase 4C) AI Reasoning Presenter entry point. Same
 * cache-key-is-the-content, same-TTL-tier reasoning as `explainResearchResult`
 * above. Never called automatically — this is a user-triggered, optional
 * layer on top of an already-complete `ReasoningResult`; the deterministic
 * `primaryConclusion`/`alternativeConclusions`/`confidence`/`uncertainty`/
 * `scenarios` already fully describe the result without this function ever
 * running.
 */
export async function explainReasoningResult(input: ReasoningExplainInput): Promise<AiExplanation> {
  const cacheKey = JSON.stringify(input);
  const cached = reasoningResultCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const raw = await getProvider().explainReasoningResult(input);
  const result = validateOrThrow<AiExplanation>(aiExplanationSchema, raw, "explainReasoningResult");
  reasoningResultCache.set(cacheKey, {
    result,
    expiresAt: Date.now() + REASONING_RESULT_CACHE_TTL_MS,
  });
  return result;
}

export type AiProviderStatus = {
  provider: AiProviderName;
  configured: boolean;
  model: string | null;
};

/** Admin/debug-level status only — never rendered as end-user-facing detail (see the admin System Health card). "configured" for the deterministic provider is always true (it needs nothing); for openai it reflects whether a key has actually been set, independent of whether that provider is even selected. `model` reflects the actual model that would be called — `OPENAI_CHAT_MODEL` if set, otherwise the same `OPENAI_DEFAULT_MODEL` fallback `lib/openai-client.ts` itself uses, rather than showing a misleading blank when the default is what's really in effect. */
export function getAiProviderStatus(): AiProviderStatus {
  const provider = getProvider();
  return {
    provider: provider.name,
    configured: provider.name === "deterministic" ? true : Boolean(serverEnv.OPENAI_API_KEY),
    model:
      provider.name === "openai" ? (serverEnv.OPENAI_CHAT_MODEL ?? OPENAI_DEFAULT_MODEL) : null,
  };
}
