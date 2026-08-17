import type { HumanAction, HumanActionConfidenceBand } from "@/features/human-action-engine/types";
import type { HumanActionTone } from "@/features/human-action-engine/presentation";
import type { DecisionBasis } from "@/features/human-action-engine/decision-basis";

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
  /**
   * Locale-Aware Decision Presentation V1 — the raw enum, never a baked
   * English string. `HUMAN_ACTION_LABEL[action]` predates this and is now
   * only a server-side/internal convenience (persisted in
   * `DecisionSnapshot.action` unchanged) — every UI render site translates
   * this at read time via the `humanAction` i18n namespace instead of
   * consuming pre-formatted prose, so EN/TR (and any future locale) render
   * correctly from the SAME canonical data with zero duplication.
   */
  action: HumanAction;
  tone: HumanActionTone;
  /** The Human Action Engine's own primary reason, copied verbatim from the persisted snapshot. Still English prose — see this feature's own doc comment in today-composer.ts for why full reason-sentence localization is a separate, larger initiative than the enum-based fields below. */
  reason: string;
  /** Raw enum the transition changed FROM — `null` when no material transition occurred within the lookback window (never fabricated). Render site composes "Changed from {t(humanAction[X])}" at read time. */
  changedFrom: HumanAction | null;
  /** 0-100 — the real underlying confidence score. */
  confidencePercent: number;
  /** Raw band — translate via the `confidenceBand` i18n namespace at render time (same locale-aware pattern as `action`). */
  confidenceBand: HumanActionConfidenceBand;
  /** Mirrors `DecisionSnapshot.criticalOverrideApplied` — lets the card distinguish a legitimate, decisive critical-override low score from a genuinely-unavailable one (Phase 10: never a bare misleading "0%"). */
  isCriticalOverride: boolean;
  /** Raw enum — translate via the `decisionBasis` i18n namespace at render time. Production Semantic + Risk-Fit Cleanup V1 Phase 2/8's original intent ("market evidence," "your risk profile," etc. — so a user can tell WHY without opening the drawer) preserved, now locale-aware. */
  decisionBasis: DecisionBasis;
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
