import { describe, expect, it } from "vitest";
import {
  agreementAtLeast,
  derivePolicyThresholds,
  healthStateAtLeast,
  healthStateAtMost,
  setupBandAtLeast,
} from "@/features/human-action-engine/policy-thresholds";
import { buildDecisionProfile } from "@/features/human-action-engine/test-fixtures";

describe("derivePolicyThresholds", () => {
  it("keeps identical evidence bars for every risk profile (Phase 21)", () => {
    const conservative = derivePolicyThresholds(buildDecisionProfile({ effectiveRiskProfile: "CONSERVATIVE" }));
    const aggressive = derivePolicyThresholds(buildDecisionProfile({ effectiveRiskProfile: "AGGRESSIVE" }));
    expect(conservative.minAgreementBandForBuy).toBe(aggressive.minAgreementBandForBuy);
    expect(conservative.minCoverageForBuy).toBe(aggressive.minCoverageForBuy);
    expect(conservative.minSetupBandForBuy).toBe(aggressive.minSetupBandForBuy);
    expect(conservative.minThesisHealthStateForBuy).toBe(aggressive.minThesisHealthStateForBuy);
  });

  it("SMALL_POSITIONS gets a tighter concentration ceiling than CONCENTRATED", () => {
    const small = derivePolicyThresholds(buildDecisionProfile({ concentrationTolerance: "SMALL_POSITIONS" }));
    const concentrated = derivePolicyThresholds(buildDecisionProfile({ concentrationTolerance: "CONCENTRATED" }));
    expect(small.concentrationCeilingPercent).toBeLessThan(concentrated.concentrationCeilingPercent);
  });

  it("PROTECT_EARLY reacts at a higher (earlier) health floor than LET_WINNERS_RUN", () => {
    const protectEarly = derivePolicyThresholds(buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }));
    const letRun = derivePolicyThresholds(buildDecisionProfile({ profitProtectionStyle: "LET_WINNERS_RUN" }));
    expect(healthStateAtLeast(protectEarly.reduceTriggerHealthFloor, letRun.reduceTriggerHealthFloor)).toBe(true);
    expect(protectEarly.reduceTriggerHealthFloor).not.toBe(letRun.reduceTriggerHealthFloor);
  });

  it("LOW_ACTIVITY requires extra confirmation; ACTIVE allows earlier confirmation", () => {
    const low = derivePolicyThresholds(buildDecisionProfile({ activityStyle: "LOW_ACTIVITY" }));
    const active = derivePolicyThresholds(buildDecisionProfile({ activityStyle: "ACTIVE" }));
    expect(low.requiresExtraConfirmation).toBe(true);
    expect(active.allowsEarlierConfirmation).toBe(true);
  });

  it("falls back to sensible defaults for a null profile", () => {
    const thresholds = derivePolicyThresholds(null);
    expect(thresholds.concentrationCeilingPercent).toBeGreaterThan(0);
    expect(thresholds.reduceTriggerHealthFloor).toBe("FRAGILE");
  });
});

describe("band comparison helpers", () => {
  it("agreementAtLeast is a real ordering, not string equality", () => {
    expect(agreementAtLeast("VERY_HIGH", "HIGH")).toBe(true);
    expect(agreementAtLeast("MIXED", "HIGH")).toBe(false);
    expect(agreementAtLeast("HIGH", "HIGH")).toBe(true);
  });

  it("setupBandAtLeast is a real ordering", () => {
    expect(setupBandAtLeast("EXCEPTIONAL", "HIGH_QUALITY")).toBe(true);
    expect(setupBandAtLeast("EARLY_SETUP", "HIGH_QUALITY")).toBe(false);
  });

  it("healthStateAtLeast/healthStateAtMost are inverse orderings", () => {
    expect(healthStateAtLeast("VERY_STRONG", "STRONG")).toBe(true);
    expect(healthStateAtLeast("FRAGILE", "STRONG")).toBe(false);
    expect(healthStateAtMost("FRAGILE", "STRONG")).toBe(true);
    expect(healthStateAtMost("VERY_STRONG", "STRONG")).toBe(false);
  });
});
