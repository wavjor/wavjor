"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { buildWavjorIntelligenceContext } from "@/features/intelligence-engine/service";
import { loadActiveAlertRuleFacts } from "@/features/intelligence-engine/actions";
import { resolveResearchRequestForFinding } from "@/features/research-engine/request-resolver";
import { peekCachedResearchResult, runRealResearch } from "@/features/research-engine/service";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { hashString } from "@/features/research-engine/hash";
import { recordResearchCompletion } from "@/features/memory-engine/integration";
import type { ResearchRequest, ResearchResult } from "@/features/research-engine/types";

/** Real session user id, or the stable dev-preview demo id — mirrors `intelligence-engine/actions.ts`'s own `resolveMemoryUserId`. */
function resolveMemoryUserId(user: { id: string } | null, isPreview: boolean): string | null {
  if (user) return user.id;
  return isPreview ? DEV_PREVIEW_USER.id : null;
}

type ResearchActionError = { error: string };

/**
 * The ONLY place a `ResearchRequest` is produced for these actions — always
 * re-derived server-side from the session's own real portfolio/watchlist/
 * alert data via `buildWavjorIntelligenceContext()`, the exact same
 * Intelligence Engine + Brain pipeline the Dashboard itself runs (matches
 * `getWavjorIntelligenceAction()`'s own established shape in
 * `intelligence-engine/actions.ts`). `findingId` is the only client-
 * suppliable value anywhere in this file — a client can never pass its own
 * `ResearchRequest` object, and nothing here would trust one if it tried.
 */
async function resolveRequestForFinding(
  findingId: string,
): Promise<ResearchActionError | { request: ResearchRequest | null }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };

  const personalInput = await getServerPersonalSummaryInput();
  if (!personalInput) return { error: "Not authenticated." };

  const activeAlertRules = await loadActiveAlertRuleFacts();
  const context = await buildWavjorIntelligenceContext({ ...personalInput, activeAlertRules });
  return { request: resolveResearchRequestForFinding(context, findingId) };
}

export type ResearchStatusResult =
  | ResearchActionError
  /** The Brain either doesn't recognize this `findingId` right now, or has decided research isn't warranted for it (see `research-hook.ts`'s gates) — the Dashboard should show no research affordance at all. */
  | { success: true; status: "not-eligible" }
  /** Eligible, but nothing has been collected yet — the Dashboard may offer a user-triggered "Research this" action. */
  | { success: true; status: "not-started" }
  /** A previous run already completed (and its cache TTL hasn't expired) — read-only, no new collection happened. */
  | { success: true; status: "available"; result: ResearchResult };

/**
 * Read-only status/result lookup — never starts a collection run. Safe to
 * call opportunistically (e.g. once per visible eligible finding) without
 * risking an unexpected paid fetch; the Dashboard uses this to show
 * research availability without blocking initial page load or auto-running
 * research.
 */
export async function getResearchStatusForFindingAction(
  findingId: string,
): Promise<ResearchStatusResult> {
  try {
    const resolved = await resolveRequestForFinding(findingId);
    if ("error" in resolved) return resolved;
    const { request } = resolved;
    if (!request || !request.researchRequired) return { success: true, status: "not-eligible" };

    const cached = peekCachedResearchResult(request);
    if (cached) return { success: true, status: "available", result: cached };
    return { success: true, status: "not-started" };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Research status is unavailable right now.",
    };
  }
}

/**
 * Explicit, user-triggered research start for one finding. Re-resolves and
 * re-validates the `ResearchRequest` itself (never accepts one from the
 * client) before calling the real, connector-backed
 * `runRealResearch()` — idempotent within a plan's TTL via the Research
 * Engine's own cache (`service.ts`/`cache.ts`), so a second click while a
 * result is still fresh never re-collects.
 *
 * Phase 3C Sprint 2 — once research genuinely finishes, records a
 * PRIOR_RESEARCH memory entry for this finding (`recordResearchCompletion`).
 * Wrapped in its own try/catch so a Memory Engine failure can never turn a
 * real, successful research result into an error response.
 */
export async function startResearchForFindingAction(
  findingId: string,
): Promise<ResearchActionError | { success: true; result: ResearchResult }> {
  try {
    const resolved = await resolveRequestForFinding(findingId);
    if ("error" in resolved) return resolved;
    const { request } = resolved;
    if (!request) return { error: "This finding is no longer available." };
    if (!request.researchRequired) return { error: "Research isn't needed for this finding." };

    const result = await runRealResearch(request);

    try {
      const { user, isPreview } = await resolveSession();
      const memoryUserId = resolveMemoryUserId(user, isPreview);
      if (memoryUserId) {
        const plan = buildResearchPlan(request);
        await recordResearchCompletion(
          memoryUserId,
          {
            findingId,
            cacheFingerprint: plan.cacheFingerprint,
            questionFingerprint: `research:q:${hashString(request.researchQuestion)}`,
            status: result.status,
            confidenceTier: result.confidence.tier,
            relatedEntities: request.targetEntities,
            expiresAt: result.expiresAt,
          },
          new Date().toISOString(),
        );
      }
    } catch (memoryError) {
      console.error("[research-engine/actions] recordResearchCompletion failed", memoryError);
    }

    return { success: true, result };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Research is unavailable right now." };
  }
}
