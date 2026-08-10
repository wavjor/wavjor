import { describe, expect, it, vi } from "vitest";

/** Quotes are mocked so the loader's live re-pricing is deterministic and no market-data path (cache or simulated fallback) is exercised. */
vi.mock("@/lib/market-data", () => ({
  getQuotes: vi.fn(async (symbols: string[]) => {
    const map = new Map<string, { symbol: string; price: number }>();
    for (const symbol of symbols) {
      map.set(symbol, { symbol, price: symbol === "USDTRY" ? 40 : 110 });
    }
    return map;
  }),
}));

import {
  isValidUserId,
  listTrackedSymbolsForUser,
  loadPersonalSummaryInputForUser,
  userProfileExists,
} from "@/features/personal-intelligence/sessionless";
import { loadActiveAlertRuleFactsForUser } from "@/features/intelligence-engine/alert-rule-facts";
import {
  buildHoldingRow,
  buildTwoUserTables,
  createFakeTrustedClient,
  UNKNOWN_USER,
  USER_A,
  USER_B,
} from "@/features/personal-intelligence/test-fixtures";

describe("sessionless user context core", () => {
  it("rejects malformed user ids before any query", () => {
    expect(isValidUserId(USER_A)).toBe(true);
    expect(isValidUserId("not-a-uuid")).toBe(false);
    expect(isValidUserId("")).toBe(false);
    expect(isValidUserId("user-1; drop table portfolios")).toBe(false);
  });

  it("loads only the requested user's data — the second user's rows never leak in", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });

    const inputA = await loadPersonalSummaryInputForUser(USER_A, client);
    expect(inputA.holdings.map((holding) => holding.symbol)).toEqual(["AAPL"]);
    expect(inputA.watchlistSymbols).toEqual(["NVDA"]);
    expect(inputA.cashBalance).toBe(1000);

    // Nothing of user B's universe (TSLA holding, BTC watchlist, 5000 cash)
    // is reachable through user A's load.
    const allASymbols = [
      ...inputA.holdings.map((holding) => holding.symbol),
      ...inputA.watchlistSymbols,
    ];
    expect(allASymbols).not.toContain("TSLA");
    expect(allASymbols).not.toContain("BTC");

    const inputB = await loadPersonalSummaryInputForUser(USER_B, client);
    expect(inputB.holdings.map((holding) => holding.symbol)).toEqual(["TSLA"]);
    expect(inputB.watchlistSymbols).toEqual(["BTC"]);
    expect(inputB.cashBalance).toBe(5000);
  });

  it("re-prices holdings from the live quote path", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    const input = await loadPersonalSummaryInputForUser(USER_A, client);
    // Stored current_price is 180; the mocked live quote is 110 and wins.
    expect(input.holdings[0].currentPrice).toBe(110);
  });

  it("treats an empty portfolio and empty watchlist as valid states, not errors", async () => {
    const client = createFakeTrustedClient({
      tables: {
        profiles: [{ id: USER_A }],
        portfolios: [],
        portfolio_holdings: [],
        watchlist_items: [],
      },
    });
    const input = await loadPersonalSummaryInputForUser(USER_A, client);
    expect(input.holdings).toEqual([]);
    expect(input.watchlistSymbols).toEqual([]);
    expect(input.cashBalance).toBe(0);
  });

  it("distinguishes an existing user from a nonexistent one deterministically", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    expect(await userProfileExists(USER_A, client)).toBe(true);
    expect(await userProfileExists(UNKNOWN_USER, client)).toBe(false);
  });

  it("throws on query failure instead of returning a fake empty portfolio", async () => {
    const client = createFakeTrustedClient({
      tables: buildTwoUserTables(),
      failTables: ["portfolios"],
    });
    await expect(loadPersonalSummaryInputForUser(USER_A, client)).rejects.toThrow(
      "portfolios query failed",
    );
    const failingProfiles = createFakeTrustedClient({
      tables: buildTwoUserTables(),
      failTables: ["profiles"],
    });
    await expect(userProfileExists(USER_A, failingProfiles)).rejects.toThrow(
      "profiles existence check failed",
    );
  });

  it("lists tracked symbols (owned + watchlisted, deduped, sorted) and returns [] for a user tracking nothing", async () => {
    const tables = buildTwoUserTables();
    tables.watchlist_items.push({ user_id: USER_A, symbol: "aapl", created_at: "2026-08-03" });
    const client = createFakeTrustedClient({ tables });
    expect(await listTrackedSymbolsForUser(USER_A, client)).toEqual(["AAPL", "NVDA"]);

    const emptyClient = createFakeTrustedClient({
      tables: {
        profiles: [{ id: USER_A }],
        portfolios: [],
        portfolio_holdings: [],
        watchlist_items: [],
      },
    });
    expect(await listTrackedSymbolsForUser(USER_A, emptyClient)).toEqual([]);
  });

  it("loads only the requested user's enabled alert rules", async () => {
    const tables = buildTwoUserTables();
    tables.alert_rules.push({
      id: "rule-a-disabled",
      user_id: USER_A,
      category: "price",
      target_label: "NVDA",
      symbol: "NVDA",
      enabled: false,
      triggered_today: false,
      condition_met: false,
    });
    const client = createFakeTrustedClient({ tables });
    const rules = await loadActiveAlertRuleFactsForUser(USER_A, client);
    expect(rules.map((rule) => rule.id)).toEqual(["rule-a"]);
    const failing = createFakeTrustedClient({ tables, failTables: ["alert_rules"] });
    await expect(loadActiveAlertRuleFactsForUser(USER_A, failing)).rejects.toThrow(
      "alert_rules query failed",
    );
  });

  it("uses portfolio membership, not user_id, to resolve holdings — a holding row from another portfolio is invisible", async () => {
    const tables = buildTwoUserTables();
    // A stray row pointing at B's portfolio with A-looking data must only
    // ever surface for B.
    tables.portfolio_holdings.push(
      buildHoldingRow({ portfolio_id: "portfolio-b", symbol: "MSFT", name: "Microsoft" }),
    );
    const client = createFakeTrustedClient({ tables });
    const inputA = await loadPersonalSummaryInputForUser(USER_A, client);
    expect(inputA.holdings.map((holding) => holding.symbol)).not.toContain("MSFT");
    const inputB = await loadPersonalSummaryInputForUser(USER_B, client);
    expect(inputB.holdings.map((holding) => holding.symbol)).toContain("MSFT");
  });
});
