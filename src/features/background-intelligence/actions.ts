"use server";

import { resolveSession } from "@/lib/session";
import {
  getBackgroundIntelligenceForUser,
  resolveWatermarkAdvance,
  shouldAdvanceWatermark,
} from "@/features/background-intelligence/service";
import {
  EMPTY_BACKGROUND_INTELLIGENCE,
  type BackgroundIntelligenceForDashboard,
} from "@/features/background-intelligence/types";
import { loadHumanActionWiringContext, type HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import { loadRecentTransitionPresentationsForUser } from "@/features/decision-tracking/recent-transitions";
import { getLatestDecisionSnapshotsForUser } from "@/features/decision-tracking/snapshot-query";
import type { DecisionTransitionPresentation } from "@/features/decision-tracking/types";

/**
 * Action-First UX V1 — best-effort load, isolated from the main
 * `getBackgroundIntelligenceForUser()` try/catch on purpose: a Human Action
 * wiring failure (e.g. a transient profile/holdings query error) must never
 * take down the entire Dashboard read (Phase 38's fallback safety) — it only
 * degrades `humanAction` to `null` on every card for this one request.
 */
async function loadHumanActionContextSafely(
  userId: string,
  supabase: Awaited<ReturnType<typeof resolveSession>>["supabase"],
): Promise<HumanActionWiringContext | undefined> {
  try {
    return await loadHumanActionWiringContext(userId, supabase);
  } catch (error) {
    console.error("[background-intelligence/actions] Human Action context load failed — falling back to technical guidance only", error);
    return undefined;
  }
}

/**
 * Position Protection & Decision Tracking V1 Phase 27 — same best-effort,
 * isolated-try/catch discipline as `loadHumanActionContextSafely` above: a
 * failure here degrades every card's `recentTransition` to `null`, never
 * the whole Dashboard read.
 */
async function loadRecentTransitionsSafely(
  userId: string,
): Promise<Map<string, DecisionTransitionPresentation>> {
  try {
    const repository = await getDecisionTrackingRepository();
    return await loadRecentTransitionPresentationsForUser({ userId, repository });
  } catch (error) {
    console.error("[background-intelligence/actions] recent decision transitions load failed — falling back to none", error);
    return new Map();
  }
}

/**
 * The one Dashboard-facing entry point into Background Intelligence.
 * `userId` is always re-derived server-side from the real session — never
 * accepted as a client argument. An unauthenticated, non-preview caller
 * gets the same honest empty shape a brand-new user with no history would
 * see, never an error thrown across the action boundary.
 *
 * Also owns the "since last visit" watermark
 * (`user_settings.background_intelligence_last_seen_at`): read BEFORE the
 * fetch (so `service.ts` can compare against it). Only ever auto-advanced
 * here when `shouldAdvanceWatermark()` says this read was genuinely calm
 * (see its doc comment — a read that surfaced findings never
 * self-acknowledges; only `acknowledgeBackgroundIntelligenceAction` below,
 * fired after the client actually renders them, may advance past real
 * findings). The calm-path candidate is `monitoringStatus.lastCheckedAt`
 * (the newest observedAt this exact read actually saw), never wall-clock
 * "now" directly — `resolveWatermarkAdvance` still clamps it defensively,
 * but anchoring to real fetched data closes the race where a background
 * evaluation completes between this read and this write and would
 * otherwise get silently skipped by a "now"-based advance. Never advances
 * on a failed/unavailable read, so a transient outage can't silently mark
 * real content as already-seen. Dev-preview has no durable per-user row to
 * write to, so it always reads/writes a null watermark (harmless —
 * preview data is never real background history anyway).
 */
export async function getBackgroundIntelligenceAction(): Promise<BackgroundIntelligenceForDashboard> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user) return EMPTY_BACKGROUND_INTELLIGENCE;
  if (isPreview) return EMPTY_BACKGROUND_INTELLIGENCE;

  const { data: settingsRow } = await supabase
    .from("user_settings")
    .select("background_intelligence_last_seen_at")
    .eq("user_id", user.id)
    .maybeSingle();
  const lastSeenWatermark = settingsRow?.background_intelligence_last_seen_at ?? null;

  const [humanActionContext, recentTransitionsBySymbol, snapshotsBySymbol] = await Promise.all([
    loadHumanActionContextSafely(user.id, supabase),
    loadRecentTransitionsSafely(user.id),
    getLatestDecisionSnapshotsForUser(user.id),
  ]);
  const result = await getBackgroundIntelligenceForUser(
    user.id,
    lastSeenWatermark,
    undefined,
    humanActionContext,
    recentTransitionsBySymbol,
    snapshotsBySymbol,
  );

  if (shouldAdvanceWatermark(result)) {
    const nowIso = new Date().toISOString();
    const nextWatermark = resolveWatermarkAdvance({
      candidate: result.monitoringStatus.lastCheckedAt ?? nowIso,
      currentWatermark: lastSeenWatermark,
      nowIso,
    });
    if (nextWatermark !== null) {
      await supabase
        .from("user_settings")
        .upsert(
          { user_id: user.id, background_intelligence_last_seen_at: nextWatermark },
          { onConflict: "user_id" },
        );
    }
  }

  return result;
}

/**
 * Explicit client acknowledgement — call this ONLY after the browser has
 * actually rendered a non-empty While You Were Away list (see
 * `WhileYouWereAwayAcknowledge`), never speculatively and never from a
 * server read alone (that's exactly the bug `shouldAdvanceWatermark`
 * closes above). `presentedThrough` should be the max `observedAt` among
 * the items the client rendered — a real, server-issued timestamp echoed
 * back from the original page response, never derived from the client's
 * own clock. Still never trusted blindly: `resolveWatermarkAdvance` clamps
 * it to server "now" (a compromised/buggy client can never silence future
 * findings by sending a fabricated future value) and enforces
 * forward-only movement (a stale, duplicate, or out-of-order call is a
 * safe, idempotent no-op — never moves the watermark backward). `userId`
 * is always the authenticated session's own id, exactly like every other
 * action in this codebase — never accepted as an argument, so a client can
 * never acknowledge (or otherwise touch) another user's watermark.
 */
export async function acknowledgeBackgroundIntelligenceAction(
  presentedThrough: string,
): Promise<void> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) return;

  const { data: settingsRow } = await supabase
    .from("user_settings")
    .select("background_intelligence_last_seen_at")
    .eq("user_id", user.id)
    .maybeSingle();
  const currentWatermark = settingsRow?.background_intelligence_last_seen_at ?? null;

  const nextWatermark = resolveWatermarkAdvance({
    candidate: presentedThrough,
    currentWatermark,
    nowIso: new Date().toISOString(),
  });
  if (nextWatermark === null) return;

  await supabase
    .from("user_settings")
    .upsert(
      { user_id: user.id, background_intelligence_last_seen_at: nextWatermark },
      { onConflict: "user_id" },
    );
}
