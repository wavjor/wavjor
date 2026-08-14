import "server-only";
import type { DecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { buildDecisionTransitionPresentation } from "@/features/decision-tracking/presentation";
import type { DecisionTransitionPresentation } from "@/features/decision-tracking/types";

/**
 * Phase 27/28 — the minimal read-side presentation hook: "TSLA changed from
 * Hold to Consider reducing 20 minutes ago." Best-effort by design (never
 * throws) — a failure here degrades every card's `recentTransition` to
 * `null`, exactly the same fallback discipline
 * `human-action-engine/context-loader.ts`'s own caller (`background-
 * intelligence/actions.ts`) already applies to `humanActionContext`.
 */

const DEFAULT_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000; // 7 days — bounded, not "forever"

export async function loadRecentTransitionPresentationsForUser(params: {
  userId: string;
  repository: DecisionTrackingRepository;
  nowIso?: string;
}): Promise<Map<string, DecisionTransitionPresentation>> {
  const result = new Map<string, DecisionTransitionPresentation>();
  try {
    const nowMs = params.nowIso ? Date.parse(params.nowIso) : Date.now();
    const sinceIso = new Date(nowMs - DEFAULT_LOOKBACK_MS).toISOString();
    const events = await params.repository.listRecentEvents(params.userId, { sinceIso });
    // `listRecentEvents` returns ascending by `occurredAt` — the last write
    // for a given symbol is therefore always the most recent one.
    for (const event of events) {
      const presentation = buildDecisionTransitionPresentation(event);
      if (presentation) result.set(event.symbol, presentation);
    }
  } catch (error) {
    console.error(
      "[decision-tracking/recent-transitions] loading recent transitions failed — degrading to none",
      error,
    );
  }
  return result;
}
