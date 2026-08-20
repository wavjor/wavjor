import type { DecisionGuidanceAction } from "@/features/decision-guidance/types";

/**
 * Master Brain — legacy Decision Guidance adapter (§1.2/§1.3).
 *
 * ARCHITECTURE RULE: Technical Guidance ≠ Final Human Action.
 *
 * `DecisionGuidanceAction` (`MONITOR/INVESTIGATE/WAIT_FOR_CONFIRMATION/
 * REVIEW_POSITION/REVIEW_RISK/NO_ACTION`) remains the existing upstream
 * TECHNICAL layer — it is read by `human-action-engine/technical-compat.ts`
 * as one input among several, never treated as equivalent to the final
 * `HumanAction`. This adapter wraps it in a canonical, explicitly-named
 * type so future Master Brain code that references "the technical read"
 * can never accidentally reach for `HumanAction` instead, or vice versa.
 *
 * This module performs NO mapping/transformation of the enum itself — it
 * is a naming/traceability wrapper only. `features/decision-guidance/`'s
 * own logic (`action-confidence.ts`, `classifier.ts`, `decision.ts`,
 * `setup-quality.ts`) is untouched.
 */
export type TechnicalGuidanceRef = {
  guidance: DecisionGuidanceAction;
  /** The symbol/entity this technical read is about — traceability only. */
  subjectKey: string;
  evaluatedAt: string;
};

export function toTechnicalGuidanceRef(params: {
  guidance: DecisionGuidanceAction;
  subjectKey: string;
  evaluatedAt: string;
}): TechnicalGuidanceRef {
  return params;
}
