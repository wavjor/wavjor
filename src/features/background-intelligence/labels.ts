import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { CauseClassification } from "@/features/cause-attribution/types";
import type { DecisionGuidanceAction } from "@/features/decision-guidance/types";

/**
 * Market Intelligence V2 Phase 11 / Radar Intelligence Presentation V2 —
 * deterministic, calm, plain-language vocabulary for the Phase 4/5/6 enum
 * fields the Radar pipeline produces. Fixed `Record` lookups — a UI layer
 * must never invent its own wording for a thesis/cause/action state.
 * `CAUSE_UNKNOWN` intentionally reads as a plain, non-alarming statement of
 * fact ("No verified cause found") rather than an absence/error — an
 * unknown cause is itself honest, trustworthy information, never hidden.
 *
 * Deliberately its own module (rather than living in `presentation.ts` or
 * `radar-intelligence-presentation.ts`) so both of those files — and any
 * other Dashboard translation layer — can depend on the same vocabulary
 * without creating a circular import between them.
 */
export const THESIS_STATE_LABEL: Record<ThesisState, string> = {
  EARLY_SETUP: "Early setup",
  CONFIRMING: "Confirming",
  CONFIRMED: "Confirmed",
  WEAKENING: "Weakening",
  INVALIDATED: "Invalidated",
  RESOLVED: "Resolved",
};

export const CAUSE_CLASSIFICATION_LABEL: Record<CauseClassification, string> = {
  CONFIRMED_CATALYST: "Confirmed catalyst",
  LIKELY_DRIVER: "Likely driver",
  CONTRIBUTING_FACTORS: "Supporting factors",
  CAUSE_UNKNOWN: "No verified cause found",
};

export const DECISION_ACTION_LABEL: Record<DecisionGuidanceAction, string> = {
  NO_ACTION: "No action needed",
  MONITOR: "Monitor",
  INVESTIGATE: "Investigate",
  WAIT_FOR_CONFIRMATION: "Wait for confirmation",
  REVIEW_POSITION: "Review position",
  REVIEW_RISK: "Review risk",
};

/** Shown only when `riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE"` — the opportunity/position itself is never hidden alongside it (Phase 5's "never hidden" rule). */
export const RISK_MISMATCH_LABEL = "Not aligned with your risk profile";
