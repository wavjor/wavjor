import type { HumanAction } from "@/features/human-action-engine/types";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import type { SmartAlertCategory, SmartAlertPersonalImpact, SmartAlertSeverity, SmartAlertTone } from "@/features/smart-alerts/types";

/**
 * Smart Alerts V2 — the ONE centralized severity/category/tone policy
 * (Phase 4). Pure, deterministic, zero I/O. Deliberately does NOT read
 * `DecisionTransition.severity` verbatim (see `types.ts`'s own doc comment
 * for why): a Dashboard-priority severity and a "should Wavjor interrupt
 * this user" severity are different questions with a few deliberately
 * different answers (`CONSIDER_BUYING -> WAIT` and `CONSIDER_REDUCING ->
 * HOLD` both rank HIGH for Dashboard tiering but only MEDIUM here — Phase
 * 11/12's own explicit "Typically: MEDIUM" instruction).
 */

/** Phase 10/30 — the "unusually strong/actionable" gate: promotes a fresh buy signal from MEDIUM to HIGH severity, and is the same bar `builder.ts` reuses to decide whether an unowned opportunity earns a MEDIUM notification at all. Deliberately high: most CONSIDER_BUYING transitions stay MEDIUM/non-notifying. */
export const STRONG_OPPORTUNITY_CONFIDENCE_FLOOR = 80;

/** Mirrors `radar-intelligence-presentation.ts`'s own `MATERIAL_WEIGHT_THRESHOLD_PERCENT` — the same "does this position materially affect the portfolio" bar, reused rather than re-invented. */
const MATERIAL_WEIGHT_THRESHOLD_PERCENT = 15;

function isPair(from: HumanAction | null, to: HumanAction, f: HumanAction, t: HumanAction): boolean {
  return from === f && to === t;
}

/**
 * Phase 5/7/8/9/10/11/12 — the named severity rules, in priority order.
 * `criticalOverride` (Phase 7's explicit, deterministic gate — mirrors
 * `HumanActionDecision.criticalOverrideApplied` verbatim, never inferred
 * from a raw score) always wins. Every other named pair is an explicit
 * table entry; anything not named falls to a conservative, ownership-aware
 * default rather than a silent MEDIUM for a real exit signal.
 */
export function classifySmartAlertSeverity(params: {
  transition: DecisionTransition;
  /** The NEW action's own confidence score (0-100) — used only for the WAIT->CONSIDER_BUYING "unusually strong" gate (Phase 10). */
  currentConfidenceScore: number;
}): SmartAlertSeverity {
  const { transition, currentConfidenceScore } = params;
  const { from, to, criticalOverride } = transition;

  if (criticalOverride) return "CRITICAL";
  if (!from) return "MEDIUM"; // defensive only — the builder never reaches a baseline (from: null) transition at all

  if (isPair(from, to, "HOLD", "CONSIDER_REDUCING")) return "HIGH";
  if (isPair(from, to, "CONSIDER_REDUCING", "CONSIDER_SELLING")) return "HIGH"; // CRITICAL only via criticalOverride above
  if (isPair(from, to, "CONSIDER_REDUCING", "HOLD")) return "MEDIUM"; // recovery
  if (isPair(from, to, "CONSIDER_BUYING", "WAIT")) return "MEDIUM"; // weakened
  if (isPair(from, to, "WAIT", "CONSIDER_BUYING")) {
    return currentConfidenceScore >= STRONG_OPPORTUNITY_CONFIDENCE_FLOOR ? "HIGH" : "MEDIUM";
  }
  if (isPair(from, to, "STAY_AWAY", "WAIT") || isPair(from, to, "WAIT", "STAY_AWAY")) return "MEDIUM";

  // Any other real transition INTO an exit-style action Wavjor hasn't
  // already named above (e.g. NO_ACTION_NEEDED -> CONSIDER_SELLING) still
  // deserves HIGH — never a silent MEDIUM default for a genuine owned exit
  // signal.
  if (to === "CONSIDER_SELLING" || to === "CONSIDER_REDUCING") return "HIGH";

  return "MEDIUM";
}

/** Phase 3 — category. Every branch maps to exactly one of the small, fixed category set; `PROFILE_OR_PORTFOLIO_RISK`/`SYSTEM_STATUS` are reserved and never produced here (no portfolio-risk/system-health input reaches this classifier). */
export function classifySmartAlertCategory(transition: DecisionTransition): SmartAlertCategory {
  const { from, to, recovery } = transition;
  if (!from) return "DECISION_CHANGED";
  if (recovery) return "POSITION_RECOVERY";
  if (to === "CONSIDER_SELLING" || to === "CONSIDER_REDUCING") return "POSITION_RISK";
  if (isPair(from, to, "WAIT", "CONSIDER_BUYING")) return "NEW_OPPORTUNITY";
  if (isPair(from, to, "CONSIDER_BUYING", "WAIT")) return "OPPORTUNITY_WEAKENED";
  return "DECISION_CHANGED";
}

/** Phase 28 — tone, kept structurally separate from severity (Phase 29). */
export function classifySmartAlertTone(transition: DecisionTransition): SmartAlertTone {
  const { from, to, recovery } = transition;
  if (!from) return "NEUTRAL";
  if (recovery) return "POSITIVE";
  if (isPair(from, to, "WAIT", "CONSIDER_BUYING")) return "POSITIVE";
  if (to === "CONSIDER_SELLING") return "RISK";
  if (to === "CONSIDER_REDUCING") return "CAUTION";
  if (isPair(from, to, "CONSIDER_BUYING", "WAIT")) return "CAUTION";
  if (isPair(from, to, "STAY_AWAY", "WAIT")) return "POSITIVE";
  if (isPair(from, to, "WAIT", "STAY_AWAY")) return "CAUTION";
  return "NEUTRAL";
}

/** Phase 6/24 — ownership + real portfolio weight, never a re-derivation of market thesis. */
export function classifyPersonalImpact(params: {
  owned: boolean;
  positionWeightPercent: number | null;
}): SmartAlertPersonalImpact {
  if (!params.owned) return "LOW";
  if (params.positionWeightPercent !== null && params.positionWeightPercent >= MATERIAL_WEIGHT_THRESHOLD_PERCENT) {
    return "HIGH";
  }
  return "MEDIUM";
}

/**
 * Phase 13 — the conservative, non-action "thesis warning" check: owned,
 * action UNCHANGED, but real, meaningful deterioration since the previous
 * evaluation. Deliberately narrow (Phase 13's own "be conservative"
 * instruction): requires BOTH a deteriorating trend AND a real double-digit
 * score drop, and is the caller's responsibility to only ever route to
 * `ACTIVITY_ONLY` (see `eligibility.ts`) — this function only detects the
 * condition, it never decides delivery. Returns `false` whenever the action
 * changed (a real transition already covers that case through
 * `classifySmartAlertSeverity` instead — this function and the transition
 * path are mutually exclusive by construction).
 */
const THESIS_WARNING_SCORE_DROP_FLOOR = 10;

export function isThesisWarningWorthy(params: {
  owned: boolean;
  previous: DecisionSnapshot;
  current: DecisionSnapshot;
}): boolean {
  const { owned, previous, current } = params;
  if (!owned) return false;
  if (previous.action !== current.action) return false;
  const deteriorating =
    current.thesisHealthTrend === "DETERIORATING" || current.thesisHealthTrend === "RAPIDLY_DETERIORATING";
  if (!deteriorating) return false;
  const scoreDelta = current.thesisHealthScore - previous.thesisHealthScore;
  return scoreDelta <= -THESIS_WARNING_SCORE_DROP_FLOOR;
}
