import { describe, expect, it } from "vitest";
import {
  countHoldingsForUser,
  EMPTY_PERSONAL_INVESTMENT_PROFILE,
  loadPersonalInvestmentProfileForUser,
  loadPersonalInvestmentProfileBundleForUser,
} from "@/features/investment-profile/service";
import type { TrustedSupabaseClient } from "@/features/investment-profile/service";

const FULL_ROW = {
  investment_goal: "BALANCED",
  investment_goal_secondary: null,
  stated_risk_label: "BALANCED",
  behavioral_risk_reaction: "WAIT",
  portfolio_decline_tolerance: "10_TO_20",
  risk_profile: "BALANCED",
  investment_horizon: "MEDIUM_TERM",
  activity_style: "BALANCED_ACTIVITY",
  experience_level: "INTERMEDIATE",
  investable_capital_range: "10K_25K",
  monthly_contribution_range: "SMALL",
  deployable_capital_amount: null,
  deployable_capital_total_cash: null,
  deployable_capital_reserved_cash: null,
  deployable_capital_currency: null,
  deployable_capital_updated_at: null,
  position_loss_tolerance: "TOL_10",
  profit_protection_preference: "BALANCED",
  concentration_comfort: "MODERATE",
  liquidity_need: "POSSIBLY",
  investment_interests: ["stocks", "etfs"],
  excluded_asset_classes: ["forex"],
  investment_profile_completed_at: "2026-08-14T00:00:00.000Z",
  investment_profile_version: 1,
  updated_at: "2026-08-14T00:00:00.000Z",
};

function stubProfileClient(
  result: { data: unknown; error: { message: string } | null } | { throws: Error },
): TrustedSupabaseClient {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => {
      if ("throws" in result) throw result.throws;
      return result;
    },
  };
  return { from: () => query } as unknown as TrustedSupabaseClient;
}

describe("investment-profile/service — loadPersonalInvestmentProfileForUser", () => {
  it("a fully-answered row maps to a fully-answered profile", async () => {
    const client = stubProfileClient({ data: FULL_ROW, error: null });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile.goal).toBe("BALANCED");
    expect(profile.effectiveRiskProfile).toBe("BALANCED");
    expect(profile.riskProfileConflict).toBe(false);
    expect(profile.profileConfidence).toBe("HIGH");
    expect(profile.preferredAssetClasses).toEqual(["stocks", "etfs"]);
    expect(profile.excludedAssetClasses).toEqual(["forex"]);
    expect(profile.completedAt).toBe("2026-08-14T00:00:00.000Z");
  });

  it("no row at all (never visited) returns the honest empty profile", async () => {
    const client = stubProfileClient({ data: null, error: null });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile).toEqual(EMPTY_PERSONAL_INVESTMENT_PROFILE);
  });

  it("a query error degrades to the empty profile, never throws", async () => {
    const client = stubProfileClient({ data: null, error: { message: "column does not exist" } });
    await expect(loadPersonalInvestmentProfileForUser("user-1", client)).resolves.toEqual(
      EMPTY_PERSONAL_INVESTMENT_PROFILE,
    );
  });

  it("a thrown connection error degrades to the empty profile, never propagates", async () => {
    const client = stubProfileClient({ throws: new Error("connection reset") });
    await expect(loadPersonalInvestmentProfileForUser("user-1", client)).resolves.toEqual(
      EMPTY_PERSONAL_INVESTMENT_PROFILE,
    );
  });

  it("an unrecognized stored enum value degrades just that field to null, not the whole row", async () => {
    const client = stubProfileClient({
      data: { ...FULL_ROW, investment_goal: "SUPER_YOLO_GAINS" },
      error: null,
    });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile.goal).toBeNull();
    expect(profile.activityStyle).toBe("BALANCED_ACTIVITY");
  });

  it("effectiveRiskProfile is always freshly re-derived from raw columns, never blindly copied from a stale risk_profile column", async () => {
    // risk_profile column says AGGRESSIVE (as if written before this module
    // existed), but the raw behavioral signals clearly disagree — the
    // profile must report the honestly re-derived (safer) value.
    const client = stubProfileClient({
      data: {
        ...FULL_ROW,
        risk_profile: "AGGRESSIVE",
        stated_risk_label: "AGGRESSIVE",
        behavioral_risk_reaction: "REDUCE_QUICKLY",
        portfolio_decline_tolerance: "UNDER_5",
      },
      error: null,
    });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile.effectiveRiskProfile).toBe("CONSERVATIVE");
    expect(profile.riskProfileConflict).toBe(true);
  });

  it("Cash / Deployable Capital V1 — raw deployable capital columns map through untouched", async () => {
    const client = stubProfileClient({
      data: {
        ...FULL_ROW,
        deployable_capital_amount: 5000,
        deployable_capital_updated_at: "2026-08-14T00:00:00.000Z",
      },
      error: null,
    });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile.deployableCapitalAmount).toBe(5000);
    expect(profile.deployableCapitalUpdatedAt).toBe("2026-08-14T00:00:00.000Z");
  });

  it("Cash / Deployable Capital V1 — no row at all -> deployable capital fields are honestly null, not 0", async () => {
    const client = stubProfileClient({ data: null, error: null });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile.deployableCapitalAmount).toBeNull();
  });

  it("a sparsely-filled row never claims HIGH confidence just because risk alone agreed", async () => {
    const client = stubProfileClient({
      data: {
        ...FULL_ROW,
        investment_goal: null,
        activity_style: null,
        position_loss_tolerance: null,
        profit_protection_preference: null,
        concentration_comfort: null,
        liquidity_need: null,
      },
      error: null,
    });
    const profile = await loadPersonalInvestmentProfileForUser("user-1", client);
    expect(profile.profileConfidence).not.toBe("HIGH");
  });
});

describe("investment-profile/service — countHoldingsForUser", () => {
  function stubHoldingsClient(portfolioIds: string[], holdingsCount: number): TrustedSupabaseClient {
    const tables: Record<string, unknown> = {
      portfolios: {
        select: () => ({ eq: async () => ({ data: portfolioIds.map((id) => ({ id })) }) }),
      },
      portfolio_holdings: {
        select: () => ({ in: async () => ({ count: holdingsCount }) }),
      },
    };
    return { from: (table: string) => tables[table] } as unknown as TrustedSupabaseClient;
  }

  it("counts holdings across all of a user's portfolios", async () => {
    const client = stubHoldingsClient(["p1", "p2"], 4);
    await expect(countHoldingsForUser("user-1", client)).resolves.toBe(4);
  });

  it("returns 0 when the user owns no portfolios at all (never queries holdings)", async () => {
    const client = stubHoldingsClient([], 0);
    await expect(countHoldingsForUser("user-1", client)).resolves.toBe(0);
  });
});

describe("investment-profile/service — loadPersonalInvestmentProfileBundleForUser", () => {
  it("composes profile + completeness + normalized DecisionUserProfile + holdings count", async () => {
    const tables: Record<string, unknown> = {
      user_settings: {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: FULL_ROW, error: null }) }) }),
      },
      portfolios: {
        select: () => ({ eq: async () => ({ data: [{ id: "p1" }] }) }),
      },
      portfolio_holdings: {
        select: () => ({ in: async () => ({ count: 2 }) }),
      },
    };
    const client = { from: (table: string) => tables[table] } as unknown as TrustedSupabaseClient;

    const bundle = await loadPersonalInvestmentProfileBundleForUser("user-1", client);
    expect(bundle.holdingsCount).toBe(2);
    expect(bundle.completeness.decisionReadyProfile).toBe(true);
    expect(bundle.completeness.positionGuidanceReady).toBe(true);
    expect(bundle.decisionUserProfile.decisionReady).toBe(true);
    expect(bundle.decisionUserProfile.effectiveRiskProfile).toBe("BALANCED");
    expect(bundle.decisionUserProfile.assetPreferences).toEqual({ preferred: ["stocks", "etfs"], excluded: ["forex"] });
  });
});
