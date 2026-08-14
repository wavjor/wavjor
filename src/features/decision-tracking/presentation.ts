import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { DecisionTransition, DecisionTransitionPresentation } from "@/features/decision-tracking/types";

/**
 * Phase 27/28/47 — the deterministic presentation adapter. `null` for a
 * non-material transition (Phase 9): nothing renders "TSLA changed" when
 * nothing actually changed. A UI surface reads this, never `DecisionTransition`
 * fields directly (same "presentation layer only ever consumes a purpose-
 * built shape" discipline as `human-action-engine/presentation.ts`).
 */
export function buildDecisionTransitionPresentation(
  transition: DecisionTransition,
): DecisionTransitionPresentation | null {
  if (!transition.material) return null;

  const fromLabel = transition.from ? HUMAN_ACTION_LABEL[transition.from] : "—";
  const toLabel = HUMAN_ACTION_LABEL[transition.to];

  return {
    headline: transition.recovery ? "Decision recovered" : "Decision changed",
    subheadline: `${fromLabel} → ${toLabel}`,
    explanation: transition.explanation,
    occurredAt: transition.occurredAt,
    severity: transition.severity,
  };
}
