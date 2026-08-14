import type { ThesisHealth } from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 38/39 — compatibility proof only, same pattern
 * as V2.1's `setup-quality-adapter.ts`. `decision-guidance/setup-quality.ts`
 * and `decision-guidance/action-confidence.ts` are UNTOUCHED and UNCONSUMED
 * by this file — nothing here is imported by either module. This exists
 * only to demonstrate the SHAPE a future integration could take:
 * `SETUP_QUALITY_CHANGED: NO`, `ACTION_CONFIDENCE_CHANGED: NO` (see the
 * final report) remain true regardless of this file's existence.
 */

/** A small, bounded hint (never a replacement term) a future phase COULD add to Setup Quality's own formula — deliberately capped low (max 8) so it could only ever nudge, never dominate, the existing 0-100 score. Unused today. */
export function toSetupQualityHealthHint(health: ThesisHealth): { healthBonusHint: number; reasonCode: string } {
  if (health.state === "VERY_STRONG" || health.state === "STRONG") {
    return { healthBonusHint: 8, reasonCode: "health-hint:strong-agreement" };
  }
  if (health.state === "INVALIDATING") {
    return { healthBonusHint: -8, reasonCode: "health-hint:invalidating-contradiction" };
  }
  return { healthBonusHint: 0, reasonCode: "health-hint:neutral" };
}

export type ActionConfidenceCautionHint = "NONE" | "WATCH" | "CAUTION";

/** A future Human Action Engine's likely first consumer of this file — "the position may still look fine by Setup Quality, but Thesis Health trend says watch closely." Unused today. */
export function toActionConfidenceCautionHint(health: ThesisHealth): ActionConfidenceCautionHint {
  if (health.state === "INVALIDATING" || health.trend === "RAPIDLY_DETERIORATING") return "CAUTION";
  if (health.trend === "DETERIORATING") return "WATCH";
  return "NONE";
}
