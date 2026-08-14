import type { HumanActionTone } from "@/features/human-action-engine/presentation";

/**
 * Dashboard Intelligence Consolidation V2 — "Today," the ONE consolidated
 * "what should I do?" section replacing "Today's Brief" + "What Matters to
 * You Today." Every field here is derived purely from an already-persisted
 * `DecisionSnapshot`/`DecisionTransition` (`today-composer.ts`) — no new
 * engine, no AI, no recomputation of Human Action policy.
 */

export type DashboardTodayItem = {
  /** = the symbol — stable, unique per user (one `DecisionSnapshot` per symbol). */
  id: string;
  symbol: string;
  owned: boolean;
  actionLabel: string;
  tone: HumanActionTone;
  /** The Human Action Engine's own primary reason, copied verbatim from the persisted snapshot. */
  reason: string;
  /** "Changed from Hold" — `null` when no material transition occurred within the lookback window (never fabricated). */
  changedFromLabel: string | null;
  /** 0-100 — the real underlying confidence score. */
  confidencePercent: number;
  confidenceLabel: string;
  /** Mirrors `DecisionSnapshot.criticalOverrideApplied` — lets the card distinguish a legitimate, decisive critical-override low score from a genuinely-unavailable one (Phase 10: never a bare misleading "0%"). */
  isCriticalOverride: boolean;
  /** Production Semantic + Risk-Fit Cleanup V1 Phase 2/8 — "market evidence," "your risk profile," "this position," "portfolio concentration," "available capital," or "multiple factors," so a user can tell WHY without opening the drawer. */
  decisionBasisLabel: string;
  watchNext: string[];
  /** `/assets/<symbol>` — always present, the guaranteed-safe navigation target. */
  href: string;
  /** Non-null only when a real `RadarIntelligencePresentation` exists for this symbol — lets the card open the shared Intelligence Drawer instead of only linking to Asset Detail. */
  presentationId: string | null;
};

export type DashboardTodayDisplayState = "items" | "calm";

export type DashboardToday = {
  displayState: DashboardTodayDisplayState;
  /** Ranked highest-priority-first, capped (Phase 10 — 2-4 primary items). */
  items: DashboardTodayItem[];
  /** How many additional qualifying items exist beyond the cap — 0 when everything qualifying is shown. */
  moreCount: number;
};

/** A compact "While You Were Away" timeline row built from a real `DecisionTransition` — never a full duplicate of a Today card (Phase 16). */
export type DecisionEventTimelineRow = {
  id: string;
  symbol: string;
  /** "Hold → Consider reducing". */
  transitionLabel: string;
  occurredAt: string;
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  /** Production Semantic + Risk-Fit Cleanup V1 Phase 5 — how many EARLIER material transitions for this same symbol were collapsed into this one row within the lookback window (0 = no collapsing happened). Real history is never deleted, only presented as one row — this count keeps that honest. */
  priorChangeCount: number;
};

/** The Dashboard footer's truthful, human-summarized monitoring state (Phase 19/20/46) — never a raw scanned/active/showing breakdown. */
export type DashboardWatchSummary = {
  monitoredCount: number;
  needsAttentionCount: number;
};
