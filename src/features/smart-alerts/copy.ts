import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import type { SmartAlertCategory } from "@/features/smart-alerts/types";

/**
 * Smart Alerts V2 Phase 8/9/26/27 — deterministic, template-based alert
 * copy. No LLM, no free text generation. Reuses `DecisionTransition.explanation`
 * (already a real, deterministic sentence — `human-action-engine/snapshot.ts`'s
 * `buildActionChangeReason()`) as the core "why," never reconstructing a
 * claim the persisted data doesn't support (Phase 35). P/L phrasing only
 * ever appears when `pnlContext`/`positionPlPercent` is genuinely non-null —
 * an unknown-cost-basis position gets the honest, generic sentence instead
 * (Phase 26).
 */

const TITLE_BY_CATEGORY: Record<SmartAlertCategory, (subject: string) => string> = {
  POSITION_RISK: (subject) => `${subject} may need attention`,
  POSITION_RECOVERY: (subject) => `${subject} improved`,
  NEW_OPPORTUNITY: (subject) => `${subject} is a new opportunity`,
  OPPORTUNITY_WEAKENED: (subject) => `${subject} is no longer a buy consideration`,
  DECISION_CHANGED: (subject) => `${subject} decision changed`,
  THESIS_WARNING: (subject) => `${subject}'s thesis is weakening`,
  PROFILE_OR_PORTFOLIO_RISK: (subject) => `${subject} needs a portfolio review`,
  SYSTEM_STATUS: (subject) => `${subject} status update`,
};

export function buildSmartAlertTitle(symbol: string | null, category: SmartAlertCategory): string {
  return TITLE_BY_CATEGORY[category](symbol ?? "This situation");
}

/** Phase 26 — real P/L only; never fabricated when cost basis is unknown (`pnlContext` is already `null` in that case — see `decision-tracking/transition.ts`'s `pnlContextOf`). */
function plClause(pnlContext: DecisionTransition["pnlContext"]): string | null {
  if (!pnlContext || pnlContext.positionPlPercent === null) return null;
  const pct = pnlContext.positionPlPercent;
  const direction = pct >= 0 ? "up" : "down";
  return `You're currently ${direction} ${Math.abs(pct).toFixed(1)}% on this position.`;
}

export function buildSmartAlertSummary(transition: DecisionTransition): string {
  const clause = plClause(transition.pnlContext);
  return clause ? `${transition.explanation} ${clause}` : transition.explanation;
}

/**
 * Smart Alerts V3 (11.1) — the "no action change" case. Always leads with
 * the current Human Action label so the reader never mistakes this for a
 * new instruction to trade, then names the real, deterministic reason
 * (thesis trend + score, never a raw internal number alone).
 */
export function buildThesisWarningSummary(current: DecisionSnapshot): string {
  const actionLabel = HUMAN_ACTION_LABEL[current.action];
  const trendPhrase =
    current.thesisHealthTrend === "RAPIDLY_DETERIORATING" ? "is deteriorating quickly" : "is weakening";
  return `No action change — still ${actionLabel.toLowerCase()} — but this position's thesis ${trendPhrase} and is worth watching.`;
}

/** Phase 27 — the one-line "what changed" header every alert surface renders alongside the summary (never a raw enum — always the plain-language label). */
export function buildSmartAlertActionLine(transition: DecisionTransition): string {
  const toLabel = HUMAN_ACTION_LABEL[transition.to];
  if (!transition.from) return toLabel;
  const fromLabel = HUMAN_ACTION_LABEL[transition.from];
  return `${fromLabel} → ${toLabel}`;
}
