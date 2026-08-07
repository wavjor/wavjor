"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import {
  getForwardConsiderations,
  getPersonalIntelligenceContext,
  getPersonalMarketInsights,
  getPersonalOpportunities,
  getPersonalSummary,
  getPortfolioIntelligence,
  getServerPersonalSummaryInput,
  getWatchlistIntelligence,
} from "@/features/personal-intelligence/service";
import { explainPersonalIntelligenceAction } from "@/features/ai-analysis/actions";
import { buildIntelligenceContextSummaries } from "@/features/intelligence-engine/service";
import { getCompressedMemoryForUser } from "@/features/memory-engine/integration";
import type {
  ForwardConsideration,
  ForwardConsiderationsInput,
  PersonalMarketInsight,
  PersonalMarketInsightsInput,
  PersonalOpportunitiesInput,
  PersonalOpportunity,
  PersonalSummary,
  PersonalSummaryInput,
  PortfolioIntelligence,
  PortfolioIntelligenceInput,
  WatchlistIntelligence,
  WatchlistIntelligenceInput,
} from "@/features/personal-intelligence/types";
import type { AiExplanation } from "@/features/ai-analysis/types";

/**
 * The client-side entry point into the Personal Intelligence service — same
 * "use server" wrapper pattern as `analyzePortfolioAction`
 * (`features/ai-analysis/actions.ts`), since `service.ts` is `server-only`
 * and the Portfolio Intelligence card is a client component (it reads
 * live-priced holdings from `useLivePortfolio()`).
 */
export async function getPortfolioIntelligenceAction(
  input: PortfolioIntelligenceInput,
): Promise<{ error: string } | { success: true; intelligence: PortfolioIntelligence }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const intelligence = getPortfolioIntelligence(input);
    return { success: true, intelligence };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Personal intelligence unavailable." };
  }
}

/**
 * Same "use server" boundary pattern as `refreshAlerts()`
 * (`features/alerts/actions.ts`): this action's own `resolveSession()` call
 * is only the auth gate for the client-facing error message —
 * `getWatchlistIntelligence()` resolves the session again itself since it
 * needs the actual `user`/`supabase` values to read `watchlist_items`, not
 * just a yes/no auth check.
 */
export async function getWatchlistIntelligenceAction(
  input: WatchlistIntelligenceInput,
): Promise<{ error: string } | { success: true; intelligence: WatchlistIntelligence }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const intelligence = await getWatchlistIntelligence(input);
    return { success: true, intelligence };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Watchlist intelligence unavailable.",
    };
  }
}

/**
 * Same auth-gate pattern as `getPortfolioIntelligenceAction` —
 * `getPersonalMarketInsights()` itself is pure over its input (no Supabase
 * read), so this action's `resolveSession()` call exists only to reject an
 * unauthenticated, non-preview caller before spending a news fetch on them.
 */
export async function getPersonalMarketInsightsAction(
  input: PersonalMarketInsightsInput,
): Promise<{ error: string } | { success: true; insights: PersonalMarketInsight[] }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const insights = await getPersonalMarketInsights(input);
    return { success: true, insights };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Personal market insights unavailable.",
    };
  }
}

/**
 * The single composite call the Dashboard's "What matters to me today?"
 * card makes — one round-trip that internally runs
 * `getPortfolioIntelligence`/`getWatchlistIntelligence`/
 * `getPersonalMarketInsights` (the latter two concurrently), rather than the
 * client calling all three actions separately.
 */
export async function getPersonalSummaryAction(
  input: PersonalSummaryInput,
): Promise<{ error: string } | { success: true; summary: PersonalSummary }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const summary = await getPersonalSummary(input);
    return { success: true, summary };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Personal summary unavailable." };
  }
}

/**
 * "Senin İçin Fırsatlar" — same auth-gate pattern as
 * `getPersonalSummaryAction`. Client-supplied `input` is acceptable here
 * (unlike the Phase 6 AI actions below) since this only reads/reframes
 * already-live-priced holdings the caller already has from
 * `useLivePortfolio()`, the same trust level `getPortfolioIntelligenceAction`
 * already has.
 */
export async function getPersonalOpportunitiesAction(
  input: PersonalOpportunitiesInput,
): Promise<{ error: string } | { success: true; opportunities: PersonalOpportunity[] }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const opportunities = await getPersonalOpportunities(input);
    return { success: true, opportunities };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Personal opportunities unavailable.",
    };
  }
}

/** "Portföyün İçin Gelecekte Neyi Düşünmelisin?" — same shape/trust level as `getPersonalOpportunitiesAction` above. */
export async function getForwardConsiderationsAction(
  input: ForwardConsiderationsInput,
): Promise<{ error: string } | { success: true; considerations: ForwardConsideration[] }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const considerations = await getForwardConsiderations(input);
    return { success: true, considerations };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Forward considerations unavailable.",
    };
  }
}

/**
 * Personal Intelligence V2 Phase 3 — the single composite call the
 * "Personal AI Briefing" card makes. Uses `getPersonalIntelligenceContext()`
 * (`service.ts`, Phase 4) — the one shared "gather all four V1 outputs and
 * build the context in a single coordinated pass" helper, also used by Ask
 * Wavjor's `sendChatMessageAction()` (`features/ai-chat/actions.ts`) — so
 * neither caller re-runs `getWatchlistIntelligence`/`getPersonalMarketInsights`
 * a second time. The resulting context is handed to
 * `explainPersonalIntelligenceAction()` (`features/ai-analysis/actions.ts`,
 * Phase 2), the only path to an AI explanation. This function never calls
 * an AI provider directly.
 *
 * Phase 6 security fix: no longer takes `input` from the client — Phase 3
 * originally trusted whatever `useLivePortfolio()`/`useWatchlistStore()`
 * supplied, the same class of bug already fixed for Ask Wavjor in Phase 5.
 * Now derives everything from `getServerPersonalSummaryInput()`, the same
 * shared, database-backed helper `analyzePortfolioAction`/
 * `sendChatMessageAction` use.
 */
export async function getPersonalAiBriefingAction(): Promise<
  { error: string } | { success: true; explanation: AiExplanation }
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
    // Phase 4C — same "same memory context as the cache fingerprint" reasoning
    // as `ai-chat/actions.ts`'s `sendChatMessageAction`: `buildIntelligenceContextSummaries`
    // now peeks the Reasoning Engine's cache keyed partly on memory fact
    // content, so this must be the real memory for the current user/preview,
    // fetched before that call rather than in parallel with it.
    const memoryUserId = user ? user.id : DEV_PREVIEW_USER.id;
    const compressedMemory = await getCompressedMemoryForUser(
      memoryUserId,
      new Date().toISOString(),
    );
    const [baseContext, intelligenceSummaries] = await Promise.all([
      getPersonalIntelligenceContext(personalContextInput),
      buildIntelligenceContextSummaries(personalContextInput, compressedMemory),
    ]);
    return await explainPersonalIntelligenceAction({ ...baseContext, ...intelligenceSummaries });
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Personal AI briefing unavailable.",
    };
  }
}
