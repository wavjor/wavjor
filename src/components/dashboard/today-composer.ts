import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { HumanAction } from "@/features/human-action-engine/types";
import { CONFIDENCE_LABEL, TONE_BY_ACTION } from "@/features/human-action-engine/presentation";
import { DECISION_BASIS_LABEL } from "@/features/human-action-engine/decision-basis";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type {
  DashboardToday,
  DashboardTodayItem,
  DashboardWatchSummary,
  DecisionEventTimelineRow,
} from "@/components/dashboard/today-types";

/**
 * Dashboard Intelligence Consolidation V2 — the ONE deterministic Dashboard
 * "Today" composer, replacing the previously-separate `daily-brief-helpers.ts`
 * (Today's Brief) + `intelligence-surface-helpers.ts` (What Matters)
 * synthesis passes for Dashboard purposes. Pure, zero I/O, zero AI, fully
 * unit-testable — same discipline as every other `*-helpers.ts` module in
 * this directory. Consumes ONLY already-persisted `DecisionSnapshot[]`/
 * `DecisionTransition[]` (Phase 30/31: never re-runs Human Action policy,
 * Evidence Engine, or any other core engine).
 *
 * PRIORITY MODEL (Phase 8/9): a snapshot QUALIFIES for "Today" when either
 * (a) its current action is one Wavjor considers actionable
 * (CONSIDER_BUYING/ADDING/REDUCING/SELLING — HOLD/WAIT/STAY_AWAY/
 * NO_ACTION_NEEDED never qualify on their own, closing the "20 HOLD cards"/
 * "every WAIT opportunity" noise problem at the source), or (b) a real
 * material `DecisionTransition` occurred for it within the caller's lookback
 * window (so a recovery back to HOLD, or a newly-triggered STAY_AWAY, still
 * surfaces even though the resulting action itself isn't in the actionable
 * set). Within qualifying candidates, tier order is:
 *   0. owned + CONSIDER_SELLING
 *   1. owned + CONSIDER_REDUCING
 *   2. any qualifying item with a real transition (recovery, new buy signal, etc.)
 *   3. unowned + CONSIDER_BUYING
 *   4. owned + CONSIDER_ADDING
 * — an owned position needing a reduce/sell decision always outranks an
 * unowned opportunity, exactly Phase 9's "TSLA -> Consider Reducing must
 * outrank unowned CRWV -> Wait" example (WAIT itself never even qualifies).
 */

export const MAX_PRIMARY_TODAY_ITEMS = 4;
export const MAX_IMPORTANT_OPPORTUNITIES = 3;

const ACTIONABLE_ACTIONS: ReadonlySet<HumanAction> = new Set([
  "CONSIDER_BUYING",
  "CONSIDER_ADDING",
  "CONSIDER_REDUCING",
  "CONSIDER_SELLING",
]);

function latestTransitionBySymbol(transitions: DecisionTransition[]): Map<string, DecisionTransition> {
  const bySymbol = new Map<string, DecisionTransition>();
  // `transitions` arrives ascending by `occurredAt` (repository contract) —
  // the last write for a given symbol is always the most recent one.
  for (const transition of transitions) {
    if (!transition.material) continue; // defense-in-depth; the repository only ever stores material events anyway
    bySymbol.set(transition.symbol, transition);
  }
  return bySymbol;
}

function tierFor(snapshot: DecisionSnapshot, hasTransition: boolean): number {
  if (snapshot.owned && snapshot.action === "CONSIDER_SELLING") return 0;
  if (snapshot.owned && snapshot.action === "CONSIDER_REDUCING") return 1;
  if (hasTransition) return 2;
  if (!snapshot.owned && snapshot.action === "CONSIDER_BUYING") return 3;
  if (snapshot.owned && snapshot.action === "CONSIDER_ADDING") return 4;
  return 5;
}

function qualifies(snapshot: DecisionSnapshot, hasTransition: boolean): boolean {
  return ACTIONABLE_ACTIONS.has(snapshot.action) || hasTransition;
}

function presentationIdForSymbol(
  symbol: string,
  presentations: Record<string, RadarIntelligencePresentation>,
): string | null {
  for (const [id, presentation] of Object.entries(presentations)) {
    if (presentation.symbol === symbol) return id;
  }
  return null;
}

function buildTodayItem(
  snapshot: DecisionSnapshot,
  transition: DecisionTransition | null,
  presentations: Record<string, RadarIntelligencePresentation>,
): DashboardTodayItem {
  return {
    id: snapshot.symbol,
    symbol: snapshot.symbol,
    owned: snapshot.owned,
    actionLabel: HUMAN_ACTION_LABEL[snapshot.action],
    tone: TONE_BY_ACTION[snapshot.action],
    reason: snapshot.reason,
    // Production Decision Consistency Fix Phase 27/28 — only ever show
    // "Changed from X" when the transition's own `to` still matches the
    // CURRENT snapshot's action; a transition superseded by a later action
    // change (e.g. Hold -> Sell -> Hold) must never be shown as if it were
    // current.
    changedFromLabel:
      transition && transition.from && transition.to === snapshot.action
        ? `Changed from ${HUMAN_ACTION_LABEL[transition.from]}`
        : null,
    confidencePercent: snapshot.humanActionConfidenceScore,
    confidenceLabel: CONFIDENCE_LABEL[snapshot.humanActionConfidence],
    decisionBasisLabel: DECISION_BASIS_LABEL[snapshot.decisionBasis],
    isCriticalOverride: snapshot.criticalOverrideApplied,
    watchNext: snapshot.watchNext,
    href: `/assets/${snapshot.symbol}`,
    presentationId: presentationIdForSymbol(snapshot.symbol, presentations),
  };
}

export function composeDashboardToday(params: {
  snapshots: DecisionSnapshot[];
  recentTransitions: DecisionTransition[];
  presentations?: Record<string, RadarIntelligencePresentation>;
  maxItems?: number;
}): DashboardToday {
  const presentations = params.presentations ?? {};
  const maxItems = params.maxItems ?? MAX_PRIMARY_TODAY_ITEMS;
  const transitionBySymbol = latestTransitionBySymbol(params.recentTransitions);

  const candidates = params.snapshots
    .map((snapshot) => {
      const transition = transitionBySymbol.get(snapshot.symbol) ?? null;
      return { snapshot, transition, tier: tierFor(snapshot, transition !== null) };
    })
    .filter(({ snapshot, transition }) => qualifies(snapshot, transition !== null))
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      // Stable, deterministic tiebreak within a tier — most recently
      // observed first, never arbitrary array order.
      return b.snapshot.observedAt.localeCompare(a.snapshot.observedAt);
    });

  const selected = candidates.slice(0, maxItems);
  const moreCount = Math.max(0, candidates.length - selected.length);

  return {
    displayState: selected.length > 0 ? "items" : "calm",
    items: selected.map(({ snapshot, transition }) => buildTodayItem(snapshot, transition, presentations)),
    moreCount,
  };
}

/**
 * Phase 21/22/23 — a SEPARATE, secondary teaser: the strongest unowned
 * CONSIDER_BUYING candidates not already surfaced in "Today" (dedup by
 * symbol against `excludeSymbols`, typically Today's own item ids). Never
 * widens to Early Signals/WAIT-tier candidates — only the action-worthy
 * CONSIDER_BUYING band, matching "Best Opportunities" not "Early Setups."
 */
export function selectImportantOpportunities(params: {
  snapshots: DecisionSnapshot[];
  excludeSymbols: ReadonlySet<string>;
  presentations?: Record<string, RadarIntelligencePresentation>;
  max?: number;
}): DashboardTodayItem[] {
  const presentations = params.presentations ?? {};
  const max = params.max ?? MAX_IMPORTANT_OPPORTUNITIES;

  return params.snapshots
    .filter((s) => !s.owned && s.action === "CONSIDER_BUYING" && !params.excludeSymbols.has(s.symbol))
    .sort((a, b) => b.humanActionConfidenceScore - a.humanActionConfidenceScore)
    .slice(0, max)
    .map((snapshot) => buildTodayItem(snapshot, null, presentations));
}

/**
 * Phase 15/16/17 — "While You Were Away"'s compact decision-transition
 * timeline: real `DecisionTransition`s only (Phase 35: never a reconstructed
 * "volume turned negative at 10:20" claim the persisted data doesn't
 * support), excluding any symbol already shown as a full Today card (Phase
 * 16: "Today owns the full action card. While Away gets compact timeline.").
 *
 * Production Semantic + Risk-Fit Cleanup V1 Phase 5 — collapsed to ONE row
 * per symbol (the latest transition), never repeating the same symbol
 * multiple times in the same short window (a real, observed pattern: a
 * position flip-flopping Hold->Sell->Hold several times in an hour used to
 * consume most of the 5-row cap with one symbol, crowding out everything
 * else). No history is deleted — `recentTransitions` remains the full,
 * untouched persisted list; only THIS presentation selects one
 * representative row per symbol. `priorChangeCount` keeps the collapsed
 * history honestly visible (never silently hidden) rather than pretending
 * only one change happened.
 */
export function buildDecisionEventTimeline(params: {
  recentTransitions: DecisionTransition[];
  excludeSymbols: ReadonlySet<string>;
  max?: number;
}): DecisionEventTimelineRow[] {
  const max = params.max ?? 5;

  const bySymbol = new Map<string, { latest: DecisionTransition; priorChangeCount: number }>();
  for (const t of params.recentTransitions) {
    if (!t.material || params.excludeSymbols.has(t.symbol)) continue;
    const existing = bySymbol.get(t.symbol);
    if (!existing) {
      bySymbol.set(t.symbol, { latest: t, priorChangeCount: 0 });
    } else if (t.occurredAt > existing.latest.occurredAt) {
      bySymbol.set(t.symbol, { latest: t, priorChangeCount: existing.priorChangeCount + 1 });
    } else {
      existing.priorChangeCount += 1;
    }
  }

  return Array.from(bySymbol.values())
    .sort((a, b) => b.latest.occurredAt.localeCompare(a.latest.occurredAt))
    .slice(0, max)
    .map(({ latest: t, priorChangeCount }) => ({
      id: t.eventId,
      symbol: t.symbol,
      transitionLabel: t.from ? `${HUMAN_ACTION_LABEL[t.from]} → ${HUMAN_ACTION_LABEL[t.to]}` : HUMAN_ACTION_LABEL[t.to],
      occurredAt: t.occurredAt,
      severity: t.severity,
      priorChangeCount,
    }));
}

/** Phase 19/20/46 — the Dashboard footer's one truthful, human-readable monitoring summary. `needsAttentionCount` is Today's own qualifying-candidate count (pre-cap), never a separate/competing count. */
export function buildWatchSummary(params: {
  monitoredCount: number;
  today: DashboardToday;
}): DashboardWatchSummary {
  return {
    monitoredCount: params.monitoredCount,
    needsAttentionCount: params.today.items.length + params.today.moreCount,
  };
}
