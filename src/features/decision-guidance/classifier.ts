import { computeActionConfidence } from "@/features/decision-guidance/action-confidence";
import {
  resolveDecisionGuidanceAction,
  resolvePositionSizing,
  resolveStrongActionEligibility,
} from "@/features/decision-guidance/decision";
import { computeSetupQuality } from "@/features/decision-guidance/setup-quality";
import type {
  DecisionGuidanceAssessment,
  DecisionGuidanceInput,
} from "@/features/decision-guidance/types";

/**
 * Market Intelligence V2 Phase 6 — the pure, deterministic Decision
 * Guidance classifier. Zero I/O, zero AI, same discipline as
 * `personal-relevance/classifier.ts`: identical inputs always produce
 * identical output. Composes the three separate scoring passes
 * (`setup-quality.ts`, `action-confidence.ts`, `decision.ts`) into one
 * assessment — never re-implements any of their logic inline.
 */
export function assessDecisionGuidance(input: DecisionGuidanceInput): DecisionGuidanceAssessment {
  const setupQuality = computeSetupQuality(input);
  const actionConfidence = computeActionConfidence(setupQuality, input.personalRelevance);
  const { action, reasonCodes: actionReasons } = resolveDecisionGuidanceAction(
    setupQuality,
    input.personalRelevance,
  );
  const strongActionEligibility = resolveStrongActionEligibility(
    setupQuality,
    input.personalRelevance,
  );
  const positionSizing = resolvePositionSizing(
    setupQuality,
    input.personalRelevance,
    input.riskProfile,
  );

  return {
    setupQuality,
    actionConfidence,
    action,
    strongActionEligibility,
    positionSizing,
    reasonCodes: actionReasons,
  };
}
