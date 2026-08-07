"use server";

import { resolveSession } from "@/lib/session";
import {
  analyzePortfolio,
  chatPersonalIntelligence,
  explainBrainFinding,
  explainIntelligenceStory,
  explainMetric,
  explainPersonalIntelligence,
  explainReasoningResult,
  explainResearchResult,
} from "@/features/ai-analysis/service";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import type {
  AiAnalysisResult,
  AiChatResponse,
  AiExplanation,
  AiMetricExplainInput,
  AiMetricExplanation,
  BrainFindingExplainInput,
  IntelligenceStoryExplainInput,
  PersonalIntelligenceContext,
  ReasoningExplainInput,
  ResearchExplainInput,
} from "@/features/ai-analysis/types";

/**
 * The only AI operation a client component calls directly for Portfolio AI
 * Analysis. Asset Detail's analysis runs entirely server-side already (its
 * page is a Server Component) and calls `analyzeAsset()` straight from
 * `features/ai-analysis/service.ts` — no action needed there. Dashboard's
 * AI Insight card and the Portfolio page's AI Optimizer panel are both
 * client components, so they go through this action instead.
 *
 * Phase 6 security fix: no longer takes holdings/cashBalance/exchangeRates
 * as a parameter — Phase 4/5 originally trusted whatever the client's
 * `useLivePortfolio()`/Zustand store supplied, which meant a crafted
 * request could feed fabricated holdings into a real OpenAI call (the exact
 * class of bug already fixed for Ask Wavjor in Phase 5, see
 * `features/ai-chat/actions.ts`'s own doc comment). Now derives everything
 * from `getServerPersonalSummaryInput()` (`features/personal-intelligence/
 * service.ts`), the same shared, database-backed helper Ask Wavjor uses.
 */
export async function analyzePortfolioAction(): Promise<
  { error: string } | { success: true; analysis: AiAnalysisResult }
> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const personalContextInput = await getServerPersonalSummaryInput();
    if (!personalContextInput) {
      return { error: "Not authenticated." };
    }
    const { holdings, cashBalance, exchangeRates } = personalContextInput;
    const analysis = await analyzePortfolio(user?.id ?? "preview", {
      holdings,
      cashBalance,
      exchangeRates,
    });
    return { success: true, analysis };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Analysis unavailable." };
  }
}

/**
 * AI Explain (Phase 6) — the client-facing entry point for explaining a
 * single already-displayed metric. `input` carries no user-identifying or
 * portfolio-specific data beyond what the caller already shows on screen
 * (see `AiMetricExplainInput`'s own doc comment in `types.ts`) — this is
 * intentionally the one AI action in this module that doesn't need to
 * derive anything from the database, since a metric's label/value is
 * already server-verified by whichever page rendered it (Asset Detail's
 * ratios, portfolio metrics) before the user ever sees an Explain button.
 */
export async function explainMetricAction(
  input: AiMetricExplainInput,
): Promise<{ error: string } | { success: true; explanation: AiMetricExplanation }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const explanation = await explainMetric(input);
    return { success: true, explanation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Explanation unavailable." };
  }
}

/**
 * Personal Intelligence V2's client-facing entry point — same shape as
 * `analyzePortfolioAction` above. `context` is expected to already be a
 * `PersonalIntelligenceContext` built by
 * `buildPersonalIntelligenceContext()` (`features/personal-intelligence/
 * context-builder.ts`); this action does not build it and does not fetch
 * any portfolio/watchlist/news data itself. `context` carries no identity
 * field (see that type's own doc comment) — the only identity this action
 * ever trusts is `resolveSession()`'s own resolved `user`, exactly like
 * every other server operation in this app. Called from
 * `getPersonalAiBriefingAction()` (`features/personal-intelligence/actions.ts`,
 * Phase 3), which renders into `PersonalAiBriefingCard`.
 */
export async function explainPersonalIntelligenceAction(
  context: PersonalIntelligenceContext,
): Promise<{ error: string } | { success: true; explanation: AiExplanation }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const explanation = await explainPersonalIntelligence(user?.id ?? "preview", context);
    return { success: true, explanation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Explanation unavailable." };
  }
}

/**
 * Wavjor Intelligence Engine's AI Interpreter entry point (section 27). The
 * client already has the `IntelligenceStory` it wants explained (from a
 * prior `getWavjorIntelligenceAction()` call) — this action doesn't re-fetch
 * or re-derive it, it only forwards the story's own headline/summary/
 * evidence/priorityBand to the provider layer. No portfolio/watchlist data
 * is re-derived here; `input` carries no identity, same discipline as
 * `explainPersonalIntelligenceAction` above.
 */
export async function explainIntelligenceStoryAction(
  input: IntelligenceStoryExplainInput,
): Promise<{ error: string } | { success: true; explanation: AiExplanation }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const explanation = await explainIntelligenceStory(input);
    return { success: true, explanation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Explanation unavailable." };
  }
}

/**
 * Wavjor Intelligence Brain's AI explainer entry point. Same shape as
 * `explainIntelligenceStoryAction` above — the client already has the
 * `RankedFinding` it wants explained (from a prior `getWavjorIntelligenceAction()`
 * call, via `context.brain.ranked`), so this action only forwards its
 * already-compact fields to the provider layer, never re-fetches or
 * re-derives anything.
 */
export async function explainBrainFindingAction(
  input: BrainFindingExplainInput,
): Promise<{ error: string } | { success: true; explanation: AiExplanation }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const explanation = await explainBrainFinding(input);
    return { success: true, explanation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Explanation unavailable." };
  }
}

/**
 * Ask Wavjor's (Phase 4) entry point into the AI provider layer. Same
 * auth-gate/`context`-carries-no-identity discipline as
 * `explainPersonalIntelligenceAction` above. `question` is the one place in
 * this entire module that carries user-authored free text — this action
 * passes it straight through to the provider without ever concatenating it
 * into anything; the provider interface itself is documented
 * (`providers/openai-provider.ts`) to keep it structurally separate from
 * system instructions once a real model is wired up. Called from
 * `sendChatMessageAction()` (`features/ai-chat/actions.ts`), never directly
 * by a client component.
 */
export async function chatPersonalIntelligenceAction(
  context: PersonalIntelligenceContext,
  question: string,
): Promise<{ error: string } | { success: true; response: AiChatResponse }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const response = await chatPersonalIntelligence(context, question);
    return { success: true, response };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Chat response unavailable." };
  }
}

/**
 * Research Engine (Phase 2C.3) AI Research Presenter entry point — same
 * shape as `explainBrainFindingAction` above. The client already has the
 * `ResearchResult` it wants explained (from a prior
 * `startResearchForFindingAction()`/`getResearchStatusForFindingAction()`
 * call, `features/research-engine/actions.ts`) and only forwards its own
 * already-compact, already-compressed fields (never a raw evidence item or
 * the full evidence store) to the provider layer — this action does not
 * re-run research and does not touch the Research Engine at all.
 */
export async function explainResearchResultAction(
  input: ResearchExplainInput,
): Promise<{ error: string } | { success: true; explanation: AiExplanation }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const explanation = await explainResearchResult(input);
    return { success: true, explanation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Explanation unavailable." };
  }
}

/**
 * Reasoning Engine (Phase 4C) AI Reasoning Presenter entry point — same
 * shape as `explainResearchResultAction` above. The client already has the
 * `ReasoningResult` it wants explained (from a prior
 * `startReasoningForFindingAction()`/`getReasoningStatusForFindingAction()`
 * call, `features/reasoning-engine/actions.ts`) and only forwards its own
 * already-compact, already-compressed fields to the provider layer — this
 * action does not re-run reasoning and does not touch the Reasoning Engine
 * at all. User-triggered only, called from `ReasoningPanel`'s own "Explain
 * with AI" button — never automatically.
 */
export async function explainReasoningResultAction(
  input: ReasoningExplainInput,
): Promise<{ error: string } | { success: true; explanation: AiExplanation }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const explanation = await explainReasoningResult(input);
    return { success: true, explanation };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Explanation unavailable." };
  }
}
