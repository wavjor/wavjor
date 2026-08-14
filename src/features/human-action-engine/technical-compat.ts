import type { DecisionGuidanceAction } from "@/features/decision-guidance/types";
import type { HumanAction } from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 Phase 46/48/49 — technical-guidance compatibility.
 * `DecisionGuidanceAction` (MONITOR/INVESTIGATE/WAIT_FOR_CONFIRMATION/
 * REVIEW_POSITION/REVIEW_RISK/NO_ACTION) is preserved verbatim, never
 * deleted or replaced (Phase 46) — this module only compares the two
 * outputs and, when they strongly disagree without a critical-override
 * justification, downgrades the Human Action to a safer one rather than
 * surfacing an unexplained strong action the technical layer never saw
 * reason to support (Phase 49's deterministic safety gate).
 */

const COMPATIBLE_HUMAN_ACTIONS: Record<DecisionGuidanceAction, ReadonlySet<HumanAction>> = {
  NO_ACTION: new Set(["NO_ACTION_NEEDED", "WAIT", "HOLD"]),
  MONITOR: new Set(["HOLD", "WAIT", "NO_ACTION_NEEDED", "CONSIDER_ADDING"]),
  INVESTIGATE: new Set(["CONSIDER_BUYING", "WAIT"]),
  WAIT_FOR_CONFIRMATION: new Set(["WAIT", "CONSIDER_BUYING"]),
  REVIEW_POSITION: new Set(["CONSIDER_REDUCING", "CONSIDER_SELLING", "HOLD"]),
  REVIEW_RISK: new Set(["CONSIDER_REDUCING", "STAY_AWAY", "CONSIDER_SELLING"]),
};

/** A downgrade target for a strong action the technical layer disagrees with and no critical override justifies — never a downgrade to a STRONGER action. */
const DOWNGRADE_TARGET: Partial<Record<HumanAction, HumanAction>> = {
  CONSIDER_BUYING: "WAIT",
  CONSIDER_ADDING: "HOLD",
};

export type TechnicalCompatibilityResult = {
  action: HumanAction;
  technicalConflict: boolean;
};

export function reconcileWithTechnicalGuidance(
  action: HumanAction,
  technicalGuidance: DecisionGuidanceAction,
  criticalOverrideApplied: boolean,
): TechnicalCompatibilityResult {
  const compatible = COMPATIBLE_HUMAN_ACTIONS[technicalGuidance].has(action);
  if (compatible) return { action, technicalConflict: false };

  // A critical override always carries its own strong evidence
  // justification (Phase 32/49) — never downgraded, but still flagged as a
  // conflict for observability (Phase 53).
  if (criticalOverrideApplied) return { action, technicalConflict: true };

  const downgrade = DOWNGRADE_TARGET[action];
  if (downgrade) return { action: downgrade, technicalConflict: true };

  // No safe downgrade target defined for this action (e.g. CONSIDER_REDUCING/
  // CONSIDER_SELLING without an override, STAY_AWAY) — surface the conflict
  // without silently changing a conservative/defensive action.
  return { action, technicalConflict: true };
}
