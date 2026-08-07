"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import {
  peekReasoningStatusForFinding,
  runReasoningForFinding,
} from "@/features/reasoning-engine/service";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * Thin server actions for the Reasoning Engine (Phase 4B) — mirrors
 * `research-engine/actions.ts`'s own shape exactly. `findingId: string` is
 * the only client-suppliable value in either action; a `ReasoningRequest`/
 * `ResearchResult`/`CompressedMemoryContext`/`ReasoningResult` is never
 * accepted from the client — both actions re-derive everything server-side
 * through `service.ts`'s one production path. Not wired into any
 * component yet.
 */

type ReasoningActionError = { error: string };

/** Real session user id, or the stable dev-preview demo id — mirrors `intelligence-engine/actions.ts`'s own `resolveMemoryUserId`. */
function resolveMemoryUserId(user: { id: string } | null, isPreview: boolean): string | null {
  if (user) return user.id;
  return isPreview ? DEV_PREVIEW_USER.id : null;
}

export type ReasoningStatusResult =
  | ReasoningActionError
  /** The current Brain run either doesn't recognize this `findingId`, or has decided reasoning isn't warranted for it — a caller should show no reasoning affordance at all. */
  | { success: true; status: "not-eligible" }
  /** Eligible, but nothing has been computed yet — a caller may offer a user-triggered "Reason about this" action. */
  | { success: true; status: "not-started" }
  /** A previous run already completed (and its cache TTL hasn't expired) — read-only, never triggers computation. */
  | { success: true; status: "available"; result: ReasoningResult };

/**
 * Read-only status/result lookup — never starts reasoning. Safe to call
 * opportunistically without risking an unexpected computation; only ever
 * peeks the Reasoning Engine's own cache (`service.ts`'s
 * `peekReasoningStatusForFinding`, which itself never calls the
 * orchestrator).
 */
export async function getReasoningStatusForFindingAction(
  findingId: string,
): Promise<ReasoningStatusResult> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };

  const userId = resolveMemoryUserId(user, isPreview);
  if (!userId) return { error: "Not authenticated." };

  try {
    const status = await peekReasoningStatusForFinding(userId, findingId);
    return { success: true, ...status };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Reasoning status is unavailable right now.",
    };
  }
}

/**
 * Explicit, user-triggered reasoning start for one finding. Uses the ONE
 * production service path (`service.ts`'s `runReasoningForFinding`) —
 * idempotent within a result's own cache TTL, so a second click while a
 * result is still fresh never recomputes.
 */
export async function startReasoningForFindingAction(
  findingId: string,
): Promise<ReasoningActionError | { success: true; result: ReasoningResult }> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) return { error: "Not authenticated." };

  const userId = resolveMemoryUserId(user, isPreview);
  if (!userId) return { error: "Not authenticated." };

  try {
    const result = await runReasoningForFinding(userId, findingId);
    if (!result) return { error: "Reasoning isn't available for this finding." };
    return { success: true, result };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Reasoning is unavailable right now.",
    };
  }
}
