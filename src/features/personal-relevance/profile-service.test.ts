import { describe, expect, it } from "vitest";
import { loadPersonalRelevanceProfileForUser } from "@/features/personal-relevance/profile-service";
import { DEFAULT_PERSONAL_RELEVANCE_PROFILE } from "@/features/personal-relevance/types";
import type { TrustedSupabaseClient } from "@/features/personal-relevance/profile-service";

/**
 * Final Production Wiring Phase — proves `loadPersonalRelevanceProfileForUser`
 * is safe for the background pipeline to call unconditionally: it must
 * never throw, regardless of whether the row exists, the query fails (e.g.
 * the migration adding `risk_profile`/`investment_horizon` hasn't landed
 * yet on this deployment), or a stored value falls outside the currently
 * known union (a legacy/unexpected value).
 */

function stubClient(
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

describe("personal-relevance/profile-service — loadPersonalRelevanceProfileForUser", () => {
  it("1. a valid stored row is read verbatim", async () => {
    const client = stubClient({
      data: { risk_profile: "AGGRESSIVE", investment_horizon: "SWING" },
      error: null,
    });
    const profile = await loadPersonalRelevanceProfileForUser("user-1", client);
    expect(profile).toEqual({ riskProfile: "AGGRESSIVE", investmentHorizon: "SWING" });
  });

  it("2. no row (user never set preferences) defaults safely", async () => {
    const client = stubClient({ data: null, error: null });
    const profile = await loadPersonalRelevanceProfileForUser("user-1", client);
    expect(profile).toEqual(DEFAULT_PERSONAL_RELEVANCE_PROFILE);
  });

  it("3. a query error (e.g. column doesn't exist yet — migration not applied) defaults safely, never throws", async () => {
    const client = stubClient({ data: null, error: { message: "column does not exist" } });
    await expect(loadPersonalRelevanceProfileForUser("user-1", client)).resolves.toEqual(
      DEFAULT_PERSONAL_RELEVANCE_PROFILE,
    );
  });

  it("4. the query throwing outright (connection failure) defaults safely, never propagates", async () => {
    const client = stubClient({ throws: new Error("connection reset") });
    await expect(loadPersonalRelevanceProfileForUser("user-1", client)).resolves.toEqual(
      DEFAULT_PERSONAL_RELEVANCE_PROFILE,
    );
  });

  it("5. an unrecognized stored risk_profile value defaults just that field, keeping a valid horizon", async () => {
    const client = stubClient({
      data: { risk_profile: "SUPER_YOLO", investment_horizon: "LONG_TERM" },
      error: null,
    });
    const profile = await loadPersonalRelevanceProfileForUser("user-1", client);
    expect(profile).toEqual({
      riskProfile: DEFAULT_PERSONAL_RELEVANCE_PROFILE.riskProfile,
      investmentHorizon: "LONG_TERM",
    });
  });

  it("6. an unrecognized stored investment_horizon value defaults just that field, keeping a valid risk profile", async () => {
    const client = stubClient({
      data: { risk_profile: "CONSERVATIVE", investment_horizon: "NEXT_WEEK" },
      error: null,
    });
    const profile = await loadPersonalRelevanceProfileForUser("user-1", client);
    expect(profile).toEqual({
      riskProfile: "CONSERVATIVE",
      investmentHorizon: DEFAULT_PERSONAL_RELEVANCE_PROFILE.investmentHorizon,
    });
  });
});
