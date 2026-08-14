import { describe, expect, it } from "vitest";
import { evaluateProfitLossProtection } from "@/features/human-action-engine/profit-loss-protection";
import { derivePolicyThresholds } from "@/features/human-action-engine/policy-thresholds";
import { buildDecisionProfile, buildPositionContext, buildThesisHealth } from "@/features/human-action-engine/test-fixtures";

describe("evaluateProfitLossProtection", () => {
  it("does nothing when there is no position", () => {
    const thresholds = derivePolicyThresholds(buildDecisionProfile());
    const result = evaluateProfitLossProtection(null, buildDecisionProfile(), buildThesisHealth(), thresholds);
    expect(result).toEqual({ triggersReduce: false, triggersSell: false, reasons: [] });
  });

  it("does nothing when cost basis is unknown, regardless of thesis trend", () => {
    const thresholds = derivePolicyThresholds(buildDecisionProfile());
    const position = buildPositionContext({ unrealizedPLPercent: null });
    const health = buildThesisHealth({ state: "FRAGILE", trend: "DETERIORATING", materiality: "MEANINGFUL" });
    const result = evaluateProfitLossProtection(position, buildDecisionProfile(), health, thresholds);
    expect(result.triggersReduce).toBe(false);
    expect(result.triggersSell).toBe(false);
  });

  it("PROTECT_EARLY triggers reduce at HEALTHY while thesis is still deteriorating and profitable", () => {
    const profile = buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: 5 });
    const health = buildThesisHealth({ state: "HEALTHY", trend: "DETERIORATING", materiality: "MEANINGFUL" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(true);
  });

  it("LET_WINNERS_RUN does NOT trigger at the same HEALTHY deterioration point", () => {
    const profile = buildDecisionProfile({ profitProtectionStyle: "LET_WINNERS_RUN" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: 5 });
    const health = buildThesisHealth({ state: "HEALTHY", trend: "DETERIORATING", materiality: "MEANINGFUL" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(false);
  });

  it("LET_WINNERS_RUN eventually triggers once state reaches WEAK", () => {
    const profile = buildDecisionProfile({ profitProtectionStyle: "LET_WINNERS_RUN" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: 5 });
    const health = buildThesisHealth({ state: "WEAK", trend: "DETERIORATING", materiality: "MEANINGFUL" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(true);
  });

  it("a sudden MAJOR drop triggers reduce even above the personal floor", () => {
    const profile = buildDecisionProfile({ profitProtectionStyle: "LET_WINNERS_RUN" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: 5 });
    const health = buildThesisHealth({ state: "STRONG", trend: "RAPIDLY_DETERIORATING", materiality: "MAJOR" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(true);
  });

  it("profitable + stable/improving trend never triggers reduce", () => {
    const thresholds = derivePolicyThresholds(buildDecisionProfile());
    const position = buildPositionContext({ unrealizedPLPercent: 8 });
    const health = buildThesisHealth({ state: "FRAGILE", trend: "STABLE" });
    const result = evaluateProfitLossProtection(position, buildDecisionProfile(), health, thresholds);
    expect(result.triggersReduce).toBe(false);
  });

  it("a loss within tolerance never triggers, even with a mediocre thesis", () => {
    const profile = buildDecisionProfile({ lossTolerance: "TOL_10" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: -4 });
    const health = buildThesisHealth({ state: "FRAGILE" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(false);
    expect(result.triggersSell).toBe(false);
  });

  it("a loss beyond tolerance does not override a STRONG, non-deteriorating thesis", () => {
    const profile = buildDecisionProfile({ lossTolerance: "TOL_3" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: -8 });
    const health = buildThesisHealth({ state: "STRONG" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(false);
    expect(result.triggersSell).toBe(false);
  });

  it("a loss beyond tolerance with a FRAGILE thesis triggers reduce", () => {
    const profile = buildDecisionProfile({ lossTolerance: "TOL_3" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: -8 });
    const health = buildThesisHealth({ state: "FRAGILE" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersReduce).toBe(true);
  });

  it("a loss beyond tolerance with a WEAK thesis triggers sell, not just reduce", () => {
    const profile = buildDecisionProfile({ lossTolerance: "TOL_3" });
    const thresholds = derivePolicyThresholds(profile);
    const position = buildPositionContext({ unrealizedPLPercent: -8 });
    const health = buildThesisHealth({ state: "WEAK" });
    const result = evaluateProfitLossProtection(position, profile, health, thresholds);
    expect(result.triggersSell).toBe(true);
  });
});
