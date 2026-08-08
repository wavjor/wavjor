"use server";

import { resolveSession } from "@/lib/session";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
import {
  peekReasoningStatusForFinding,
  runReasoningForFinding,
} from "@/features/reasoning-engine/service";
import { createSupabaseReasoningFeedbackRepository } from "@/features/reasoning-engine/feedback-repository";
import { recordReasoningEvent } from "@/features/reasoning-engine/observability";
import type {
  ReasoningFeedback,
  ReasoningFeedbackType,
  ReasoningResult,
} from "@/features/reasoning-engine/types";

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

// ---------------------------------------------------------------------------
// Phase 4D.2 — User feedback on a persisted ReasoningResult
// ---------------------------------------------------------------------------

const REASONING_FEEDBACK_TYPES: ReadonlySet<string> = new Set([
  "HELPFUL",
  "NOT_HELPFUL",
  "UNCLEAR",
]);

function isReasoningFeedbackType(value: string): value is ReasoningFeedbackType {
  return REASONING_FEEDBACK_TYPES.has(value);
}

/**
 * Real, session-authenticated users only — deliberately never the
 * dev-preview demo user. A dev-preview `ReasoningResult` is never persisted
 * (`service.ts`'s `persistSafely` skips `DEV_PREVIEW_USER.id` entirely,
 * Phase 4D.1), so no `reasoning_results` row ever exists for it to attach
 * feedback to; failing fast here is more honest than a guaranteed
 * foreign-key rejection one Supabase round trip later.
 */
async function requireRealUser(): Promise<
  | {
      user: NonNullable<Awaited<ReturnType<typeof resolveSession>>["user"]>;
      supabase: Awaited<ReturnType<typeof resolveSession>>["supabase"];
    }
  | { error: string }
> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) {
    return {
      error: isPreview ? "Feedback isn't available in preview mode." : "Not authenticated.",
    };
  }
  return { user, supabase };
}

/**
 * Sets (creates or updates) the current user's own feedback on one
 * persisted `ReasoningResult`, identified only by its opaque
 * `reasoningResultId` string — never a `ReasoningFeedback` object accepted
 * from the client. This is DATA ONLY (Phase 4D.2): it never reruns
 * Reasoning or Research, never touches `reasoning_results`, and never
 * changes the `ReasoningResult` a caller already has in hand — the RLS-
 * scoped client from `resolveSession()` both writes the row and enforces,
 * at the database level, that `reasoningResultId` actually belongs to this
 * same user (see the Phase 4D.2 migration's insert/update policies).
 */
export async function setReasoningFeedbackAction(
  reasoningResultId: string,
  feedbackType: string,
): Promise<ReasoningActionError | { success: true; feedback: ReasoningFeedback }> {
  const outcome = await requireRealUser();
  if ("error" in outcome) return outcome;

  if (!isReasoningFeedbackType(feedbackType)) {
    return { error: "Invalid feedback type." };
  }

  try {
    const repository = createSupabaseReasoningFeedbackRepository(outcome.supabase);
    const feedback = await repository.setReasoningFeedback(
      outcome.user.id,
      reasoningResultId,
      feedbackType,
      new Date().toISOString(),
    );
    // A repeat submission upserts the same row (Phase 4D.2's "one current
    // row" rule) — `createdAt` only ever changes on the original insert, so
    // a mismatch against `updatedAt` is a reliable, cheap "this was an
    // update, not a fresh submission" signal without a second read.
    const wasUpdate = feedback.createdAt !== feedback.updatedAt;
    recordReasoningEvent({
      type: wasUpdate ? "REASONING_FEEDBACK_UPDATED" : "REASONING_FEEDBACK_SUBMITTED",
      timestamp: new Date().toISOString(),
      userId: outcome.user.id,
      isDevPreview: false,
      reasoningResultId,
      feedbackType,
    });
    return { success: true, feedback };
  } catch (error) {
    recordReasoningEvent({
      type: "REASONING_FEEDBACK_FAILED",
      timestamp: new Date().toISOString(),
      userId: outcome.user.id,
      isDevPreview: false,
      reasoningResultId,
    });
    return {
      error: error instanceof Error ? error.message : "Couldn't save feedback right now.",
    };
  }
}

/** Read-only lookup of the current user's own feedback on one persisted `ReasoningResult` — `feedback: null` is an honest "nothing submitted yet" outcome, never fabricated. */
export async function getReasoningFeedbackAction(
  reasoningResultId: string,
): Promise<ReasoningActionError | { success: true; feedback: ReasoningFeedback | null }> {
  const outcome = await requireRealUser();
  if ("error" in outcome) return outcome;

  try {
    const repository = createSupabaseReasoningFeedbackRepository(outcome.supabase);
    const feedback = await repository.getReasoningFeedback(outcome.user.id, reasoningResultId);
    return { success: true, feedback };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Couldn't load feedback right now.",
    };
  }
}
