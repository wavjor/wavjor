import { describe, expect, it } from "vitest";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

function stubClient(
  result: { data: unknown; error: { message: string } | null } | { throws: Error },
): SupabaseClient<Database> {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => {
      if ("throws" in result) throw result.throws;
      return result;
    },
  };
  return { from: () => query } as unknown as SupabaseClient<Database>;
}

describe("feature-flags/service — isFeatureFlagEnabled", () => {
  it("1. a real enabled+full-rollout row returns true", async () => {
    const client = stubClient({
      data: {
        key: "global_market_scanner",
        is_enabled: true,
        rollout_percentage: 100,
        target_plans: [],
        target_user_ids: [],
      },
      error: null,
    });
    await expect(isFeatureFlagEnabled({ key: "global_market_scanner", client })).resolves.toBe(
      true,
    );
  });

  it("2. missing row (never created) returns false, never throws", async () => {
    const client = stubClient({ data: null, error: null });
    await expect(
      isFeatureFlagEnabled({ key: "market_intelligence_v2_discovery", userId: "u1", client }),
    ).resolves.toBe(false);
  });

  it("3. a query error returns false, never throws", async () => {
    const client = stubClient({ data: null, error: { message: "relation does not exist" } });
    await expect(isFeatureFlagEnabled({ key: "any_flag", client })).resolves.toBe(false);
  });

  it("4. the query throwing outright returns false, never propagates", async () => {
    const client = stubClient({ throws: new Error("network error") });
    await expect(isFeatureFlagEnabled({ key: "any_flag", client })).resolves.toBe(false);
  });

  it("5. a disabled row returns false even with a targeted user", async () => {
    const client = stubClient({
      data: {
        key: "market_intelligence_v2_discovery",
        is_enabled: false,
        rollout_percentage: 100,
        target_plans: [],
        target_user_ids: ["u1"],
      },
      error: null,
    });
    await expect(
      isFeatureFlagEnabled({
        key: "market_intelligence_v2_discovery",
        userId: "u1",
        client,
      }),
    ).resolves.toBe(false);
  });

  it("6. a targeted user is enabled even at 0% rollout", async () => {
    const client = stubClient({
      data: {
        key: "market_intelligence_v2_discovery",
        is_enabled: true,
        rollout_percentage: 0,
        target_plans: [],
        target_user_ids: ["u1"],
      },
      error: null,
    });
    await expect(
      isFeatureFlagEnabled({
        key: "market_intelligence_v2_discovery",
        userId: "u1",
        client,
      }),
    ).resolves.toBe(true);
  });
});
