import type { HumanAction, HumanActionThesisContext } from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 Phase 27 — urgency. Deliberately NOT mapped purely
 * from the action label (the task's own instruction): a `CONSIDER_SELLING`
 * from a slow, ordinary WEAK read is `MEDIUM`/`HIGH`; a `CONSIDER_SELLING`
 * from a critical-contradiction override is `CRITICAL` — same action,
 * different urgency, because the underlying evidence velocity differs.
 */
export function computeUrgency(
  action: HumanAction,
  thesis: HumanActionThesisContext,
  criticalOverrideApplied: boolean,
): "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" {
  if (criticalOverrideApplied) return "CRITICAL";

  switch (action) {
    case "CONSIDER_SELLING":
      return thesis.health.rapidDeterioration ? "CRITICAL" : "HIGH";
    case "CONSIDER_REDUCING":
      return thesis.health.trend === "RAPIDLY_DETERIORATING" ? "HIGH" : "MEDIUM";
    case "STAY_AWAY":
      return "MEDIUM";
    case "CONSIDER_BUYING":
    case "CONSIDER_ADDING":
      return "LOW";
    case "WAIT":
    case "HOLD":
    case "NO_ACTION_NEEDED":
    default:
      return "LOW";
  }
}
