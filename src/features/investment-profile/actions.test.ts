import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ resolveSession: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { resolveSession } from "@/lib/session";
import {
  completeInvestmentProfileReview,
  saveAssetClassPreferences,
  saveCapitalContext,
  saveDeployableCapital,
  saveHorizonAndActivity,
  saveInvestmentGoal,
  saveLossAndProfitPreferences,
  savePositionSizingPreferences,
  saveRiskPreferences,
} from "@/features/investment-profile/actions";

const mockedResolveSession = vi.mocked(resolveSession);
const USER = { id: "user-1", email: "u@example.com" } as never;

function stubSupabase(error: { message: string } | null = null) {
  const upsertCalls: unknown[] = [];
  const builder = {
    upsert: (payload: unknown) => {
      upsertCalls.push(payload);
      return Promise.resolve({ data: null, error });
    },
  };
  return { client: { from: () => builder } as never, upsertCalls };
}

beforeEach(() => {
  mockedResolveSession.mockReset();
});

describe("saveInvestmentGoal", () => {
  it("rejects an invalid goal value before ever touching the database", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await saveInvestmentGoal({ goal: "GET_RICH_QUICK" });

    expect("error" in result).toBe(true);
    expect(upsertCalls).toHaveLength(0);
  });

  it("an unauthenticated, non-preview caller is rejected", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: false, supabase: {} as never });
    const result = await saveInvestmentGoal({ goal: "BALANCED" });
    expect(result).toEqual({ error: "Not authenticated." });
  });

  it("dev-preview succeeds without writing (no real user row to write to)", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });
    const result = await saveInvestmentGoal({ goal: "BALANCED" });
    expect(result).toEqual({ success: true });
  });

  it("always writes to the session's own user_id, never a client-supplied one (cross-user write is structurally impossible)", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    // Even if a caller tries to smuggle a userId into the payload, the zod
    // schema only accepts goal/secondaryGoal — there is no field for it to
    // land in, and the upsert always uses `user.id` from the session.
    await saveInvestmentGoal({ goal: "BALANCED", userId: "someone-elses-id" });

    expect(upsertCalls[0]).toMatchObject({ user_id: "user-1" });
  });
});

describe("saveRiskPreferences", () => {
  it("rejects a payload with no risk signal at all", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await saveRiskPreferences({
      statedRiskLabel: null,
      behavioralRiskReaction: null,
      portfolioDeclineTolerance: null,
      concentrationComfort: null,
    });

    expect("error" in result).toBe(true);
    expect(upsertCalls).toHaveLength(0);
  });

  it("derives and writes the effective (never raw client-claimed) risk_profile column", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    await saveRiskPreferences({
      statedRiskLabel: "AGGRESSIVE",
      behavioralRiskReaction: "REDUCE_QUICKLY",
      portfolioDeclineTolerance: "UNDER_5",
      concentrationComfort: null,
    });

    expect(upsertCalls[0]).toMatchObject({
      stated_risk_label: "AGGRESSIVE",
      risk_profile: "CONSERVATIVE",
    });
  });

  it("a database error surfaces as {error}, never throws", async () => {
    const { client } = stubSupabase({ message: "constraint violation" });
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await saveRiskPreferences({
      statedRiskLabel: "BALANCED",
      behavioralRiskReaction: null,
      portfolioDeclineTolerance: null,
      concentrationComfort: null,
    });

    expect(result).toEqual({ error: "constraint violation" });
  });
});

describe("saveHorizonAndActivity / saveCapitalContext / saveLossAndProfitPreferences / saveAssetClassPreferences", () => {
  it("saveHorizonAndActivity writes horizon + activity + experience", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    await saveHorizonAndActivity({
      investmentHorizon: "LONG_TERM",
      activityStyle: "LOW_ACTIVITY",
      experienceLevel: "BEGINNER",
    });

    expect(upsertCalls[0]).toMatchObject({
      investment_horizon: "LONG_TERM",
      activity_style: "LOW_ACTIVITY",
      experience_level: "BEGINNER",
    });
  });

  it("saveCapitalContext rejects an invalid capital range", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await saveCapitalContext({
      investableCapitalRange: "A_MILLION_DOLLARS",
      monthlyContributionRange: null,
      liquidityNeed: null,
    });

    expect("error" in result).toBe(true);
    expect(upsertCalls).toHaveLength(0);
  });

  it("saveLossAndProfitPreferences writes both fields", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    await saveLossAndProfitPreferences({
      positionLossTolerance: "TOL_10",
      profitProtectionPreference: "PROTECT_EARLY",
    });

    expect(upsertCalls[0]).toMatchObject({
      position_loss_tolerance: "TOL_10",
      profit_protection_preference: "PROTECT_EARLY",
    });
  });

  it("saveAssetClassPreferences writes both preferred and excluded lists", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    await saveAssetClassPreferences({ preferred: ["stocks", "crypto"], excluded: ["forex"] });

    expect(upsertCalls[0]).toMatchObject({
      investment_interests: ["stocks", "crypto"],
      excluded_asset_classes: ["forex"],
    });
  });
});

describe("saveDeployableCapital", () => {
  it("writes an explicit amount and always server-stamps updatedAt/currency", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    await saveDeployableCapital({ amount: 5000, totalCash: null, reservedCash: null });

    const payload = upsertCalls[0] as Record<string, unknown>;
    expect(payload).toMatchObject({
      user_id: "user-1",
      deployable_capital_amount: 5000,
      deployable_capital_currency: "USD",
    });
    expect(new Date(payload.deployable_capital_updated_at as string).toString()).not.toBe(
      "Invalid Date",
    );
  });

  it("rejects a negative amount before ever touching the database", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await saveDeployableCapital({
      amount: -100,
      totalCash: null,
      reservedCash: null,
    });

    expect("error" in result).toBe(true);
    expect(upsertCalls).toHaveLength(0);
  });

  it("clearing a previously-set figure back to null (unknown) is a valid write, not blocked", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await saveDeployableCapital({
      amount: null,
      totalCash: null,
      reservedCash: null,
    });

    expect(result).toEqual({ success: true });
    expect(upsertCalls[0]).toMatchObject({ deployable_capital_amount: null });
  });

  it("always writes to the session's own user_id, never a client-supplied one", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    await saveDeployableCapital({
      amount: 100,
      totalCash: null,
      reservedCash: null,
      userId: "someone-elses-id",
    });

    expect(upsertCalls[0]).toMatchObject({ user_id: "user-1" });
  });

  it("an unauthenticated, non-preview caller is rejected", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: false, supabase: {} as never });
    const result = await saveDeployableCapital({
      amount: 100,
      totalCash: null,
      reservedCash: null,
    });
    expect(result).toEqual({ error: "Not authenticated." });
  });
});

describe("completeInvestmentProfileReview", () => {
  it("writes a fresh ISO timestamp", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await completeInvestmentProfileReview();

    expect(result).toEqual({ success: true });
    const payload = upsertCalls[0] as { investment_profile_completed_at: string };
    expect(new Date(payload.investment_profile_completed_at).toString()).not.toBe("Invalid Date");
  });
});

describe("savePositionSizingPreferences", () => {
  it("rejects an out-of-range weight before ever touching the database", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await savePositionSizingPreferences({
      maxSinglePositionWeightPercent: 150,
      targetPositionCount: 10,
    });

    expect("error" in result).toBe(true);
    expect(upsertCalls).toHaveLength(0);
  });

  it("saves both fields, and allows clearing back to null (honest 'unknown', never a fabricated default)", async () => {
    const { client, upsertCalls } = stubSupabase();
    mockedResolveSession.mockResolvedValue({ user: USER, isPreview: false, supabase: client });

    const result = await savePositionSizingPreferences({
      maxSinglePositionWeightPercent: null,
      targetPositionCount: null,
    });

    expect(result).toEqual({ success: true });
    expect(upsertCalls[0]).toEqual({
      user_id: "user-1",
      max_single_position_weight_percent: null,
      target_position_count: null,
    });
  });

  it("dev-preview succeeds without writing", async () => {
    mockedResolveSession.mockResolvedValue({ user: null, isPreview: true, supabase: {} as never });
    const result = await savePositionSizingPreferences({
      maxSinglePositionWeightPercent: 15,
      targetPositionCount: 12,
    });
    expect(result).toEqual({ success: true });
  });
});
