import { describe, expect, it } from "vitest";
import { buildUserDataExport } from "@/features/settings/export";

type TableData = Record<string, unknown[]>;

function createMockSupabase(tables: TableData) {
  return {
    from(table: string) {
      const rows = tables[table] ?? [];
      const builder = {
        select() {
          return builder;
        },
        eq() {
          return builder;
        },
        in() {
          return Promise.resolve({ data: rows });
        },
        maybeSingle() {
          return Promise.resolve({ data: rows[0] ?? null });
        },
        then(resolve: (result: { data: unknown[] }) => unknown) {
          return Promise.resolve({ data: rows }).then(resolve);
        },
      };
      return builder;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("buildUserDataExport", () => {
  it("gathers every user-scoped table into one export object", async () => {
    const supabase = createMockSupabase({
      profiles: [{ id: "u1", full_name: "Ada Lovelace" }],
      user_settings: [{ user_id: "u1", locale: "en" }],
      portfolios: [{ id: "p1", user_id: "u1", name: "Main" }],
      portfolio_holdings: [{ id: "h1", portfolio_id: "p1", symbol: "AAPL" }],
      watchlist_items: [{ user_id: "u1", symbol: "TSLA" }],
      alert_rules: [{ id: "a1", user_id: "u1" }],
      notifications: [{ id: "n1", user_id: "u1" }],
    });

    const result = await buildUserDataExport("u1", supabase);

    expect(result.profile).toEqual({ id: "u1", full_name: "Ada Lovelace" });
    expect(result.settings).toEqual({ user_id: "u1", locale: "en" });
    expect(result.portfolios).toEqual([{ id: "p1", user_id: "u1", name: "Main" }]);
    expect(result.portfolioHoldings).toEqual([{ id: "h1", portfolio_id: "p1", symbol: "AAPL" }]);
    expect(result.watchlistItems).toEqual([{ user_id: "u1", symbol: "TSLA" }]);
    expect(result.alertRules).toEqual([{ id: "a1", user_id: "u1" }]);
    expect(result.notifications).toEqual([{ id: "n1", user_id: "u1" }]);
    expect(typeof result.exportedAt).toBe("string");
  });

  it("returns empty holdings without querying when the user has no portfolios", async () => {
    const supabase = createMockSupabase({
      profiles: [{ id: "u2" }],
      portfolios: [],
    });

    const result = await buildUserDataExport("u2", supabase);

    expect(result.portfolios).toEqual([]);
    expect(result.portfolioHoldings).toEqual([]);
  });

  it("degrades every field to an honest empty value when the user has no rows anywhere", async () => {
    const supabase = createMockSupabase({});

    const result = await buildUserDataExport("u3", supabase);

    expect(result.profile).toBeNull();
    expect(result.settings).toBeNull();
    expect(result.portfolios).toEqual([]);
    expect(result.portfolioHoldings).toEqual([]);
    expect(result.watchlistItems).toEqual([]);
    expect(result.alertRules).toEqual([]);
    expect(result.notifications).toEqual([]);
  });
});
