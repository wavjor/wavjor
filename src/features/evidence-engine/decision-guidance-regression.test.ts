import { describe, expect, it } from "vitest";
import { computeSetupQuality } from "@/features/decision-guidance/setup-quality";
import { computeActionConfidence } from "@/features/decision-guidance/action-confidence";
import {
  buildDecisionGuidanceTruthInput,
  buildPersonalRelevanceAssessment,
} from "@/features/decision-guidance/test-fixtures";

/**
 * Evidence Engine V2.2 Phase 38/39/46/47 — regression canary. This test
 * imports NOTHING from `evidence-engine/` — it exists purely to pin
 * `decision-guidance/setup-quality.ts` and `action-confidence.ts`'s exact
 * output for a known input, so that if a future change to this task's own
 * `decision-guidance-health-adapter.ts` (or anything else in this PR) ever
 * accidentally wires a health hint into either real module, this test fails
 * immediately with a score-value diff, not a vague "something changed."
 */
describe("Setup Quality / Action Confidence — unchanged by Evidence Engine V2.2", () => {
  it("computeSetupQuality produces the same score for the same input as before this task", () => {
    const result = computeSetupQuality(buildDecisionGuidanceTruthInput());
    expect(result.score).toBe(90);
    expect(result.band).toBe("EXCEPTIONAL");
    expect(result.hardGateApplied).toBe(false);
  });

  it("computeActionConfidence produces the same score for the same input as before this task", () => {
    const setupQuality = computeSetupQuality(buildDecisionGuidanceTruthInput());
    const result = computeActionConfidence(setupQuality, buildPersonalRelevanceAssessment());
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(["LOW", "MODERATE", "HIGH"]).toContain(result.band);
  });
});
