import { describe, expect, it } from "vitest";
import {
  saveAssetClassPreferencesSchema,
  saveCapitalContextSchema,
  saveDeployableCapitalSchema,
  saveHorizonAndActivitySchema,
  saveInvestmentGoalSchema,
  saveLossAndProfitPreferencesSchema,
  saveRiskPreferencesSchema,
} from "@/features/investment-profile/schema";

describe("saveInvestmentGoalSchema", () => {
  it("accepts a valid goal", () => {
    expect(saveInvestmentGoalSchema.safeParse({ goal: "CAPITAL_GROWTH" }).success).toBe(true);
  });

  it("rejects an invalid goal", () => {
    expect(saveInvestmentGoalSchema.safeParse({ goal: "MOON_SHOT" }).success).toBe(false);
  });

  it("allows an optional secondary goal", () => {
    const parsed = saveInvestmentGoalSchema.safeParse({ goal: "BALANCED", secondaryGoal: "INCOME" });
    expect(parsed.success).toBe(true);
  });
});

describe("saveRiskPreferencesSchema", () => {
  it("rejects a payload where every risk signal is null", () => {
    const result = saveRiskPreferencesSchema.safeParse({
      statedRiskLabel: null,
      behavioralRiskReaction: null,
      portfolioDeclineTolerance: null,
      concentrationComfort: null,
    });
    expect(result.success).toBe(false);
  });

  it("accepts a payload with only a behavioral answer and no self-label", () => {
    const result = saveRiskPreferencesSchema.safeParse({
      statedRiskLabel: null,
      behavioralRiskReaction: "WAIT",
      portfolioDeclineTolerance: null,
      concentrationComfort: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid behavioral reaction value", () => {
    const result = saveRiskPreferencesSchema.safeParse({
      statedRiskLabel: "BALANCED",
      behavioralRiskReaction: "PANIC_SELL_EVERYTHING",
      portfolioDeclineTolerance: null,
      concentrationComfort: null,
    });
    expect(result.success).toBe(false);
  });
});

describe("saveHorizonAndActivitySchema", () => {
  it("requires a valid horizon but allows null activity/experience", () => {
    const result = saveHorizonAndActivitySchema.safeParse({
      investmentHorizon: "LONG_TERM",
      activityStyle: null,
      experienceLevel: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid horizon", () => {
    const result = saveHorizonAndActivitySchema.safeParse({
      investmentHorizon: "NEXT_WEEK",
      activityStyle: null,
      experienceLevel: null,
    });
    expect(result.success).toBe(false);
  });
});

describe("saveCapitalContextSchema", () => {
  it("accepts a valid capital/contribution/liquidity combination", () => {
    const result = saveCapitalContextSchema.safeParse({
      investableCapitalRange: "10K_25K",
      monthlyContributionRange: "SMALL",
      liquidityNeed: "POSSIBLY",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid capital range", () => {
    const result = saveCapitalContextSchema.safeParse({
      investableCapitalRange: "A_MILLION_DOLLARS",
      monthlyContributionRange: null,
      liquidityNeed: null,
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid contribution range", () => {
    const result = saveCapitalContextSchema.safeParse({
      investableCapitalRange: null,
      monthlyContributionRange: "TOO_MUCH",
      liquidityNeed: null,
    });
    expect(result.success).toBe(false);
  });
});

describe("saveDeployableCapitalSchema", () => {
  it("accepts an explicit amount with no total/reserved", () => {
    const result = saveDeployableCapitalSchema.safeParse({ amount: 5000, totalCash: null, reservedCash: null });
    expect(result.success).toBe(true);
  });

  it("accepts a total/reserved pair with no explicit amount", () => {
    const result = saveDeployableCapitalSchema.safeParse({ amount: null, totalCash: 10000, reservedCash: 4000 });
    expect(result.success).toBe(true);
  });

  it("accepts every field null (clearing back to unknown)", () => {
    const result = saveDeployableCapitalSchema.safeParse({ amount: null, totalCash: null, reservedCash: null });
    expect(result.success).toBe(true);
  });

  it("rejects a negative amount", () => {
    const result = saveDeployableCapitalSchema.safeParse({ amount: -1, totalCash: null, reservedCash: null });
    expect(result.success).toBe(false);
  });

  it("accepts an explicit zero (a real, known zero — distinct from null)", () => {
    const result = saveDeployableCapitalSchema.safeParse({ amount: 0, totalCash: null, reservedCash: null });
    expect(result.success).toBe(true);
  });
});

describe("saveLossAndProfitPreferencesSchema", () => {
  it("accepts valid loss tolerance and profit protection values", () => {
    const result = saveLossAndProfitPreferencesSchema.safeParse({
      positionLossTolerance: "TOL_10",
      profitProtectionPreference: "PROTECT_EARLY",
    });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid loss tolerance band", () => {
    const result = saveLossAndProfitPreferencesSchema.safeParse({
      positionLossTolerance: "TOL_50",
      profitProtectionPreference: null,
    });
    expect(result.success).toBe(false);
  });
});

describe("saveAssetClassPreferencesSchema", () => {
  it("accepts non-overlapping preferred/excluded lists", () => {
    const result = saveAssetClassPreferencesSchema.safeParse({ preferred: ["stocks"], excluded: ["forex"] });
    expect(result.success).toBe(true);
  });

  it("rejects an invalid asset class value", () => {
    const result = saveAssetClassPreferencesSchema.safeParse({ preferred: ["nfts"], excluded: [] });
    expect(result.success).toBe(false);
  });
});
