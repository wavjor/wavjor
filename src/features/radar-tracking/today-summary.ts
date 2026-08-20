import type { HumanAction } from "@/features/human-action-engine/types";
import type {
  RadarCandidateItem,
  RadarOpportunityItem,
  RadarOwnedItem,
} from "@/features/radar-tracking/types";

/**
 * Today Experience V1 (Phase 5) — pure, deterministic composers over
 * Phase 3's already-computed `RadarOwnedItem`/`RadarOpportunityItem`/
 * `RadarCandidateItem` lists. No I/O, no LLM, no re-scoring — every
 * function here only selects/summarizes facts those lists already carry.
 */

function isSameCalendarDay(isoA: string, isoB: string): boolean {
  const a = new Date(isoA);
  const b = new Date(isoB);
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

export type TodayRadarActivity = {
  ownedChangesToday: number;
  riskChangesToday: number;
  newOpportunitiesToday: number;
};

/** `nowIso` is always passed in (never `new Date()` internally) so this stays deterministic and testable. */
export function summarizeTodayRadarActivity(params: {
  owned: RadarOwnedItem[];
  opportunities: RadarOpportunityItem[];
  nowIso: string;
}): TodayRadarActivity {
  const ownedToday = params.owned.filter(
    (item) =>
      item.lastTransition && isSameCalendarDay(item.lastTransition.occurredAt, params.nowIso),
  );
  const riskToday = ownedToday.filter(
    (item) => item.presentation?.tone === "negative" || item.presentation?.tone === "caution",
  );
  const opportunitiesToday = params.opportunities.filter((item) =>
    isSameCalendarDay(item.transition.occurredAt, params.nowIso),
  );

  return {
    ownedChangesToday: ownedToday.length,
    riskChangesToday: riskToday.length,
    newOpportunitiesToday: opportunitiesToday.length,
  };
}

/** Never clickable, never a scan-count/technical status — a single honest, natural sentence. Priority: risk > new opportunity > plan changes > nothing new. */
export function buildTodayRadarMessage(activity: TodayRadarActivity): string {
  if (activity.riskChangesToday > 0) {
    return "Radar noticed something worth your attention in your portfolio today and updated your plan accordingly.";
  }
  if (activity.newOpportunitiesToday > 0) {
    return "Radar found a new opportunity today and added it to your plan.";
  }
  if (activity.ownedChangesToday > 0) {
    return `Radar finished today's analysis and reflected ${activity.ownedChangesToday} important change${activity.ownedChangesToday === 1 ? "" : "s"} in your daily plan.`;
  }
  return "Radar finished today's analysis. No changes to your daily plan today.";
}

const OWNED_PLAN_PRIORITY: Partial<Record<HumanAction, number>> = {
  CONSIDER_SELLING: 0,
  CONSIDER_REDUCING: 1,
  CONSIDER_ADDING: 2,
  HOLD: 3,
};

/**
 * "Your Portfolio Plan" — owned items only, max 3, priority order
 * sell/reduce > add > hold. Never NO_ACTION_NEEDED. A HOLD is included
 * whether or not it has a recent transition attached: `lastTransition` is
 * only ever set from a MATERIAL decision-tracking transition (see
 * `composer.ts`), and a brand-new/freshly-imported holding's very first
 * evaluation is intentionally non-material (`baselineTransition` in
 * `decision-tracking/transition.ts`) — gating HOLD on `lastTransition`
 * used to make a real, currently-owned position (correctly shown in
 * Portfolio/Radar) silently vanish from Today's plan forever. The same
 * authoritative owned holding must appear consistently across all three.
 */
export function selectTodayPortfolioPlan(owned: RadarOwnedItem[], max = 3): RadarOwnedItem[] {
  const eligible = owned.filter(
    (item) => item.action !== null && item.action in OWNED_PLAN_PRIORITY,
  );

  return [...eligible]
    .sort((a, b) => (OWNED_PLAN_PRIORITY[a.action!] ?? 99) - (OWNED_PLAN_PRIORITY[b.action!] ?? 99))
    .slice(0, max);
}

/**
 * "Candidates worth a look" — unowned, max 3. CONSIDER_BUYING items win
 * outright when any exist; otherwise the strongest (highest-confidence)
 * WAIT items, which must read as waiting, never actionable.
 */
export function selectTodayCandidates(
  candidates: RadarCandidateItem[],
  max = 3,
): RadarCandidateItem[] {
  const buying = candidates.filter((item) => item.action === "CONSIDER_BUYING");
  if (buying.length > 0) return buying.slice(0, max);

  const waiting = candidates
    .filter((item) => item.action === "WAIT")
    .sort(
      (a, b) => (b.presentation?.confidencePercent ?? 0) - (a.presentation?.confidencePercent ?? 0),
    );

  return waiting.slice(0, max);
}
