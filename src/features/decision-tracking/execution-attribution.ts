import type { HumanAction } from "@/features/human-action-engine/types";
import type { DecisionTransition } from "@/features/decision-tracking/types";
import type { PortfolioTransactionKind } from "@/features/portfolio/position-types";

/**
 * Recommendation -> Execution Attribution (Product Shell / Legacy Cleanup
 * Pass, section 5). Pure, deterministic, zero I/O — decides whether an
 * EXECUTED transaction can be safely linked to a Wavjor recommendation that
 * existed for the same symbol before it, WITHOUT touching the Human Action
 * Engine/Decision Tracking internals that produced the recommendation
 * itself. This module only reads already-persisted `DecisionTransition`
 * rows; it never re-evaluates, re-scores, or invents a recommended price/
 * amount/percentage the engine didn't produce (Human Action Engine
 * deliberately never emits position sizing — see `radar-tracking/types.ts`'s
 * `RadarOpportunityItem.recommendedAmount` doc comment).
 *
 * Dates in `portfolio_transactions` are deliberately DATE-ONLY (no time of
 * day — see `position-schema.ts`), so comparisons here are at CALENDAR-DAY
 * granularity (UTC), not millisecond ordering: a recommendation that
 * occurred earlier the SAME day as the transaction still counts as active
 * for it (the exact real-world case this pass names: "Radar recommended
 * CONSIDER_SELLING today; the user reduced the position today").
 */

/** Only a recommendation whose ACTION is compatible with what was actually executed may ever be linked — an incompatible pair (e.g. WAIT -> BUY, HOLD -> SELL) never counts as "the recommendation caused this," no matter how recent. */
const COMPATIBLE_TRANSACTION_KINDS: Record<HumanAction, ReadonlySet<PortfolioTransactionKind>> = {
  CONSIDER_BUYING: new Set(["BUY"]),
  CONSIDER_ADDING: new Set(["ADD"]),
  CONSIDER_REDUCING: new Set(["REDUCE"]),
  CONSIDER_SELLING: new Set(["REDUCE", "CLOSE"]),
  HOLD: new Set(),
  WAIT: new Set(),
  STAY_AWAY: new Set(),
  NO_ACTION_NEEDED: new Set(),
};

export function isActionCompatibleWithTransactionKind(
  action: HumanAction,
  kind: PortfolioTransactionKind,
): boolean {
  return COMPATIBLE_TRANSACTION_KINDS[action].has(kind);
}

/**
 * How many days a recommendation stays "active" for attribution purposes.
 * A deliberate, documented staleness bound (not a fabricated financial
 * value) — without it, an old recommendation that was later superseded
 * could otherwise be found "compatible" with a much-later, genuinely
 * unrelated manual trade. 30 days is a conservative window: long enough for
 * a real user to act on a still-current Radar plan, short enough that a
 * long-abandoned recommendation never silently claims credit.
 */
export const MAX_RECOMMENDATION_AGE_DAYS = 30;

function toUtcDayKey(iso: string): string {
  return iso.slice(0, 10); // "YYYY-MM-DD" — valid for both a date-only string and a full ISO timestamp
}

function daysBetweenDayKeys(earlierDayKey: string, laterDayKey: string): number {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return Math.round((Date.parse(laterDayKey) - Date.parse(earlierDayKey)) / MS_PER_DAY);
}

export type ActiveRecommendation = { action: HumanAction; occurredAt: string };

/**
 * The recommendation that was ACTIVE for this symbol as of the transaction
 * date: the most recent transition on-or-before that calendar day. Returns
 * `null` when there's no transition at all before the transaction, or the
 * closest one is older than `MAX_RECOMMENDATION_AGE_DAYS` — either way,
 * "no safely identifiable recommendation," never a guess.
 */
export function findActiveRecommendationAction(params: {
  transactionAt: string;
  /** MUST already be every material transition for the SAME symbol, ascending by `occurredAt` (`listRecentEvents({symbol})`'s natural order). */
  transitionsAscending: DecisionTransition[];
}): ActiveRecommendation | null {
  const txnDayKey = toUtcDayKey(params.transactionAt);

  let active: DecisionTransition | null = null;
  for (const transition of params.transitionsAscending) {
    if (toUtcDayKey(transition.occurredAt) > txnDayKey) break;
    active = transition;
  }
  if (!active) return null;

  const ageDays = daysBetweenDayKeys(toUtcDayKey(active.occurredAt), txnDayKey);
  if (ageDays > MAX_RECOMMENDATION_AGE_DAYS) return null;

  return { action: active.to, occurredAt: active.occurredAt };
}

/**
 * The one entry point: `null` unless a real, recent, ACTION-COMPATIBLE
 * recommendation was active for this symbol on the transaction's date.
 * Ambiguity/staleness/incompatibility all safely resolve to `null` here —
 * the caller (`describeTransactionSource`) keeps "Your own trade" as the
 * default, never assuming a Wavjor link that isn't safely identifiable.
 */
export function resolveExecutionAttribution(params: {
  transactionKind: PortfolioTransactionKind;
  transactionAt: string;
  transitionsAscending: DecisionTransition[];
}): HumanAction | null {
  const active = findActiveRecommendationAction(params);
  if (!active) return null;
  if (!isActionCompatibleWithTransactionKind(active.action, params.transactionKind)) return null;
  return active.action;
}
