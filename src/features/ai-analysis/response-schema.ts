import { z } from "zod";

/**
 * Ask Wavjor's structured response contract — enforced identically
 * regardless of which `AiProvider` produced the result. `features/ai-analysis/
 * service.ts`'s `chatPersonalIntelligence()` is the single place this schema
 * is applied; neither `sendChatMessageAction()` nor the UI need to know a
 * provider could ever return something malformed, because nothing malformed
 * ever gets past this validation.
 *
 * Limits mirror the caps already established elsewhere in this phase:
 * `answer` at 4000 chars matches `ai_chat_messages.content`'s database
 * backstop (`supabase/migrations/20260803000000_ai_chat_credits_and_
 * conversations.sql`); the array caps keep the structured extras compact
 * enough to render as a few bullet points/badges, never a second wall of
 * text.
 */
export const AI_CHAT_MAX_KEY_POINTS = 5;
export const AI_CHAT_MAX_RELATED_ASSETS = 5;
export const AI_CHAT_MAX_WARNINGS = 5;
export const AI_CHAT_MAX_ANSWER_LENGTH = 4000;
const AI_CHAT_MAX_ITEM_LENGTH = 300;
const AI_CHAT_MAX_SYMBOL_LENGTH = 20;

/**
 * What the OpenAI provider instructs the model to return — snake_case,
 * matches the JSON schema sent in the Structured Outputs request
 * (`providers/openai-provider.ts`). Never trusted as-is: every field is
 * parsed through this before being mapped into the camelCase
 * `AiChatResponse` contract below. A model response that fails this parse
 * is treated as a provider failure (not silently coerced), which
 * `sendChatMessageAction()`'s existing catch/refund path already handles.
 */
export const openAiChatModelOutputSchema = z.object({
  answer: z.string().trim().min(1).max(AI_CHAT_MAX_ANSWER_LENGTH),
  key_points: z
    .array(z.string().trim().min(1).max(AI_CHAT_MAX_ITEM_LENGTH))
    .max(AI_CHAT_MAX_KEY_POINTS)
    .default([]),
  related_assets: z
    .array(z.string().trim().min(1).max(AI_CHAT_MAX_SYMBOL_LENGTH))
    .max(AI_CHAT_MAX_RELATED_ASSETS)
    .default([]),
  warnings: z
    .array(z.string().trim().min(1).max(AI_CHAT_MAX_ITEM_LENGTH))
    .max(AI_CHAT_MAX_WARNINGS)
    .default([]),
  confidence: z.number().min(0).max(100),
});
export type OpenAiChatModelOutput = z.infer<typeof openAiChatModelOutputSchema>;

/**
 * The plain-JSON-Schema twin of `openAiChatModelOutputSchema` above, in the
 * shape OpenAI's Structured Outputs (`response_format: json_schema`) API
 * expects. Kept as a hand-written literal rather than derived from the zod
 * schema (this codebase has no zod-to-JSON-Schema dependency, and adding one
 * for a single request shape isn't justified) — if a field is ever added to
 * one, add it to the other in the same change.
 */
export const AI_CHAT_MODEL_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string" },
    key_points: { type: "array", items: { type: "string" } },
    related_assets: { type: "array", items: { type: "string" } },
    warnings: { type: "array", items: { type: "string" } },
    confidence: { type: "number" },
  },
  required: ["answer", "key_points", "related_assets", "warnings", "confidence"],
  additionalProperties: false,
} as const;

/**
 * The final Ask Wavjor response contract — every `AiProvider.
 * chatPersonalIntelligence()` implementation's return value is validated
 * against this in `service.ts` before it reaches `chatPersonalIntelligenceAction`/
 * `sendChatMessageAction`. `provider`/`model` are validated too (not just
 * trusted) since a future third provider could otherwise return a value
 * outside the known set.
 */
export const aiChatResponseSchema = z.object({
  answer: z.string().trim().min(1).max(AI_CHAT_MAX_ANSWER_LENGTH),
  keyPoints: z
    .array(z.string().trim().min(1).max(AI_CHAT_MAX_ITEM_LENGTH))
    .max(AI_CHAT_MAX_KEY_POINTS),
  relatedAssets: z
    .array(z.string().trim().min(1).max(AI_CHAT_MAX_SYMBOL_LENGTH))
    .max(AI_CHAT_MAX_RELATED_ASSETS),
  warnings: z
    .array(z.string().trim().min(1).max(AI_CHAT_MAX_ITEM_LENGTH))
    .max(AI_CHAT_MAX_WARNINGS),
  confidence: z.number().min(0).max(100),
  generatedAt: z.string(),
  provider: z.enum(["deterministic", "openai"]),
  model: z.string().nullable(),
});

/**
 * Phase 6 — `AiAnalysisResult` (Asset/Portfolio AI Analysis). Same
 * discipline as Ask Wavjor above: a snake_case model-output schema for what
 * the OpenAI provider actually asks the model to return, a hand-written
 * JSON-Schema twin for the Structured Outputs request, and a final camelCase
 * schema `service.ts` validates every provider's result against (this is
 * new — Phase 4/5 never validated `analyzeAsset`/`analyzePortfolio`'s output
 * at all, since the deterministic provider couldn't produce anything
 * malformed; a real OpenAI provider can, so this closes that gap).
 */
const AI_ANALYSIS_MAX_KEY_FACTORS = 6;
const AI_ANALYSIS_MAX_RISKS = 6;
const AI_ANALYSIS_MAX_CATALYSTS = 5;
const AI_ANALYSIS_MAX_RELATED_ASSETS = 5;
const AI_ANALYSIS_MAX_ITEM_LENGTH = 300;
const AI_ANALYSIS_MAX_SUMMARY_LENGTH = 1000;
const AI_ANALYSIS_MAX_MOMENTUM_LENGTH = 100;
const AI_ANALYSIS_MAX_SYMBOL_LENGTH = 20;

export const openAiAnalysisModelOutputSchema = z.object({
  sentiment: z.enum(["bullish", "neutral", "bearish"]),
  confidence: z.number().min(0).max(100),
  score: z.number().min(0).max(100),
  summary: z.string().trim().min(1).max(AI_ANALYSIS_MAX_SUMMARY_LENGTH),
  key_factors: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_ITEM_LENGTH))
    .max(AI_ANALYSIS_MAX_KEY_FACTORS)
    .default([]),
  risks: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_ITEM_LENGTH))
    .max(AI_ANALYSIS_MAX_RISKS)
    .default([]),
  catalysts: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_ITEM_LENGTH))
    .max(AI_ANALYSIS_MAX_CATALYSTS)
    .default([]),
  related_assets: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_SYMBOL_LENGTH))
    .max(AI_ANALYSIS_MAX_RELATED_ASSETS)
    .default([]),
  momentum: z.string().trim().min(1).max(AI_ANALYSIS_MAX_MOMENTUM_LENGTH),
});
export type OpenAiAnalysisModelOutput = z.infer<typeof openAiAnalysisModelOutputSchema>;

export const AI_ANALYSIS_MODEL_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    sentiment: { type: "string", enum: ["bullish", "neutral", "bearish"] },
    confidence: { type: "number" },
    score: { type: "number" },
    summary: { type: "string" },
    key_factors: { type: "array", items: { type: "string" } },
    risks: { type: "array", items: { type: "string" } },
    catalysts: { type: "array", items: { type: "string" } },
    related_assets: { type: "array", items: { type: "string" } },
    momentum: { type: "string" },
  },
  required: [
    "sentiment",
    "confidence",
    "score",
    "summary",
    "key_factors",
    "risks",
    "catalysts",
    "related_assets",
    "momentum",
  ],
  additionalProperties: false,
} as const;

export const aiAnalysisResultSchema = z.object({
  sentiment: z.enum(["bullish", "neutral", "bearish"]),
  confidence: z.number().min(0).max(100),
  score: z.number().min(0).max(100),
  summary: z.string().trim().min(1).max(AI_ANALYSIS_MAX_SUMMARY_LENGTH),
  keyFactors: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_ITEM_LENGTH))
    .max(AI_ANALYSIS_MAX_KEY_FACTORS),
  risks: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_ITEM_LENGTH))
    .max(AI_ANALYSIS_MAX_RISKS),
  catalysts: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_ITEM_LENGTH))
    .max(AI_ANALYSIS_MAX_CATALYSTS),
  relatedAssets: z
    .array(z.string().trim().min(1).max(AI_ANALYSIS_MAX_SYMBOL_LENGTH))
    .max(AI_ANALYSIS_MAX_RELATED_ASSETS),
  momentum: z.string().trim().min(1).max(AI_ANALYSIS_MAX_MOMENTUM_LENGTH),
  generatedAt: z.string(),
  provider: z.enum(["deterministic", "openai"]),
  model: z.string().nullable(),
  sourceDataTimestamp: z.string(),
});

/**
 * Phase 6 — `AiExplanation` (Personal Intelligence / AI Briefing). Prose
 * only, matching that type's own "no numeric field" discipline — the model
 * is asked for a single `explanation` string, nothing else.
 */
const AI_EXPLANATION_MAX_LENGTH = 1500;

export const openAiExplanationModelOutputSchema = z.object({
  explanation: z.string().trim().min(1).max(AI_EXPLANATION_MAX_LENGTH),
});

export const AI_EXPLANATION_MODEL_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: { explanation: { type: "string" } },
  required: ["explanation"],
  additionalProperties: false,
} as const;

export const aiExplanationSchema = z.object({
  explanation: z.string().trim().min(1).max(AI_EXPLANATION_MAX_LENGTH),
  generatedAt: z.string(),
  provider: z.enum(["deterministic", "openai"]),
  model: z.string().nullable(),
});

/**
 * Phase 6 — AI Explain (`AiMetricExplanation`). `whyItMatters`/`why_it_matters`
 * deliberately allow an empty string (no `.min(1)`) — a metric explanation
 * with nothing beyond the plain definition to add is a valid, honest result,
 * not a malformed one.
 */
const AI_METRIC_EXPLAIN_MAX_LENGTH = 600;

export const openAiMetricExplainModelOutputSchema = z.object({
  explanation: z.string().trim().min(1).max(AI_METRIC_EXPLAIN_MAX_LENGTH),
  why_it_matters: z.string().trim().max(AI_METRIC_EXPLAIN_MAX_LENGTH).default(""),
});

export const AI_METRIC_EXPLAIN_MODEL_OUTPUT_JSON_SCHEMA = {
  type: "object",
  properties: {
    explanation: { type: "string" },
    why_it_matters: { type: "string" },
  },
  required: ["explanation", "why_it_matters"],
  additionalProperties: false,
} as const;

export const aiMetricExplanationSchema = z.object({
  explanation: z.string().trim().min(1).max(AI_METRIC_EXPLAIN_MAX_LENGTH),
  whyItMatters: z.string().trim().max(AI_METRIC_EXPLAIN_MAX_LENGTH),
  generatedAt: z.string(),
  provider: z.enum(["deterministic", "openai"]),
  model: z.string().nullable(),
});
