import { describe, expect, it } from "vitest";
import { evaluateFeatureFlag } from "@/features/feature-flags/evaluator";
import type { FeatureFlagRecord } from "@/features/feature-flags/types";

function buildFlag(overrides: Partial<FeatureFlagRecord> = {}): FeatureFlagRecord {
  return {
    key: "test_flag",
    isEnabled: true,
    rolloutPercentage: 100,
    targetPlans: [],
    targetUserIds: [],
    ...overrides,
  };
}

describe("feature-flags/evaluator — evaluateFeatureFlag", () => {
  it("1. missing flag (no row) → false", () => {
    expect(evaluateFeatureFlag(null, { userId: "u1" })).toEqual({
      enabled: false,
      reasonCode: "flag-not-found",
    });
  });

  it("2. disabled flag → false, regardless of targeting/rollout", () => {
    const flag = buildFlag({ isEnabled: false, rolloutPercentage: 100, targetUserIds: ["u1"] });
    expect(evaluateFeatureFlag(flag, { userId: "u1" }).enabled).toBe(false);
  });

  it("3. enabled + explicit target_user_ids match → deterministic allow, even at 0% rollout", () => {
    const flag = buildFlag({ rolloutPercentage: 0, targetUserIds: ["u1", "u2"] });
    expect(evaluateFeatureFlag(flag, { userId: "u1" })).toEqual({
      enabled: true,
      reasonCode: "targeted-user",
    });
  });

  it("4. enabled + a non-targeted user falls through to rollout, never blocked by an unrelated targeting list", () => {
    const flag = buildFlag({ rolloutPercentage: 100, targetUserIds: ["u1"] });
    expect(evaluateFeatureFlag(flag, { userId: "other-user" }).enabled).toBe(true);
  });

  it("5. rollout_percentage bucketing is deterministic — identical (key, userId) always produces the same result", () => {
    const flag = buildFlag({ rolloutPercentage: 50 });
    const first = evaluateFeatureFlag(flag, { userId: "stable-user-id" });
    const second = evaluateFeatureFlag(flag, { userId: "stable-user-id" });
    expect(first).toEqual(second);
  });

  it("6. rollout_percentage: 0 is always false, even with a userId supplied", () => {
    const flag = buildFlag({ rolloutPercentage: 0 });
    expect(evaluateFeatureFlag(flag, { userId: "any-user" })).toEqual({
      enabled: false,
      reasonCode: "rollout-zero",
    });
  });

  it("7. rollout_percentage: 100 is always true, even with NO userId — a purely global on/off flag works", () => {
    const flag = buildFlag({ rolloutPercentage: 100 });
    expect(evaluateFeatureFlag(flag, {})).toEqual({ enabled: true, reasonCode: "rollout-full" });
  });

  it("8. a partial rollout with no userId fails closed to false — never guesses", () => {
    const flag = buildFlag({ rolloutPercentage: 50 });
    expect(evaluateFeatureFlag(flag, {})).toEqual({
      enabled: false,
      reasonCode: "rollout-requires-stable-identity",
    });
  });

  it("9. target_plans match → deterministic allow, even at 0% rollout", () => {
    const flag = buildFlag({ rolloutPercentage: 0, targetPlans: ["enterprise"] });
    expect(evaluateFeatureFlag(flag, { userId: "u1", plan: "enterprise" })).toEqual({
      enabled: true,
      reasonCode: "targeted-plan",
    });
  });

  it("10. a non-matching plan falls through to rollout rather than being blocked", () => {
    const flag = buildFlag({ rolloutPercentage: 100, targetPlans: ["enterprise"] });
    expect(evaluateFeatureFlag(flag, { userId: "u1", plan: "free" }).enabled).toBe(true);
  });

  it("11. a roughly-even split across many userIds — the deterministic bucketing isn't degenerate (all-true or all-false)", () => {
    const flag = buildFlag({ rolloutPercentage: 50 });
    const results = Array.from({ length: 200 }, (_, i) =>
      evaluateFeatureFlag(flag, { userId: `user-${i}` }),
    );
    const enabledCount = results.filter((r) => r.enabled).length;
    expect(enabledCount).toBeGreaterThan(40);
    expect(enabledCount).toBeLessThan(160);
  });
});
