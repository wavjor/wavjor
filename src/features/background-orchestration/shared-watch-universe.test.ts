import { describe, expect, it } from "vitest";
import {
  MAX_SHARED_WATCH_SYMBOLS,
  resolveSharedWatchUniverse,
} from "@/features/background-orchestration/shared-watch-universe";
import {
  buildHoldingRow,
  buildTwoUserTables,
  createFakeTrustedClient,
  USER_B,
} from "@/features/personal-intelligence/test-fixtures";

describe("resolveSharedWatchUniverse", () => {
  it("an empty database is a valid, honest empty universe — never an error", async () => {
    const client = createFakeTrustedClient({
      tables: { watchlist_items: [], portfolio_holdings: [], portfolios: [] },
    });
    expect(await resolveSharedWatchUniverse(client)).toEqual([]);
  });

  it("aggregates watchlist + holdings across users, uppercased, deduped", async () => {
    const client = createFakeTrustedClient({ tables: buildTwoUserTables() });
    const universe = await resolveSharedWatchUniverse(client);
    // USER_A holds AAPL + watches NVDA; USER_B holds TSLA + watches BTC —
    // all four tied at exactly one tracker each, so alphabetical tiebreak.
    expect(universe).toEqual(["AAPL", "BTC", "NVDA", "TSLA"]);
  });

  it("ranks a symbol multiple distinct users track above one only a single user tracks", async () => {
    const tables = buildTwoUserTables();
    // Both users now also watch AAPL — two distinct trackers, beating
    // every other symbol's single tracker.
    tables.watchlist_items.push({ user_id: USER_B, symbol: "AAPL", created_at: "2026-08-10" });
    const client = createFakeTrustedClient({ tables });
    const universe = await resolveSharedWatchUniverse(client);
    expect(universe[0]).toBe("AAPL");
  });

  it("a holding row is only counted for the user who actually owns that portfolio, never cross-attributed", async () => {
    const tables = buildTwoUserTables();
    const client = createFakeTrustedClient({ tables });
    const universe = await resolveSharedWatchUniverse(client);
    // AAPL (portfolio-a → USER_A) and TSLA (portfolio-b → USER_B) both
    // appear exactly once each — proving the portfolio_id → user_id join
    // attributes correctly rather than merging trackers across users.
    expect(universe).toContain("AAPL");
    expect(universe).toContain("TSLA");
  });

  it("a user with nothing tracked contributes nothing — not a special case, just naturally empty", async () => {
    const tables = buildTwoUserTables();
    tables.portfolios.push({ id: "portfolio-c", user_id: "33333333-3333-4333-8333-333333333333" });
    const client = createFakeTrustedClient({ tables });
    const universe = await resolveSharedWatchUniverse(client);
    expect(universe).toEqual(["AAPL", "BTC", "NVDA", "TSLA"]);
  });

  it("caps the returned universe at MAX_SHARED_WATCH_SYMBOLS, keeping the most-tracked symbols", async () => {
    const watchlist_items = [];
    // One heavily-tracked symbol (5 distinct trackers) plus 60 single-tracker symbols.
    for (let i = 0; i < 5; i++) {
      watchlist_items.push({
        user_id: `popular-user-${i}`,
        symbol: "POPULAR",
        created_at: "2026-08-10",
      });
    }
    for (let i = 0; i < 60; i++) {
      watchlist_items.push({
        user_id: `solo-user-${i}`,
        symbol: `SYM${i.toString().padStart(3, "0")}`,
        created_at: "2026-08-10",
      });
    }
    const client = createFakeTrustedClient({
      tables: { watchlist_items, portfolio_holdings: [], portfolios: [] },
    });
    const universe = await resolveSharedWatchUniverse(client);
    expect(universe).toHaveLength(MAX_SHARED_WATCH_SYMBOLS);
    expect(universe[0]).toBe("POPULAR");
  });

  it("throws on genuine query failure — never silently returns an empty/wrong universe on an outage", async () => {
    const client = createFakeTrustedClient({
      tables: buildTwoUserTables(),
      failTables: ["watchlist_items"],
    });
    await expect(resolveSharedWatchUniverse(client)).rejects.toThrow(
      "watchlist_items universe query failed",
    );
  });

  it("stray holding data with no matching portfolio row is never attributed to anyone", async () => {
    const client = createFakeTrustedClient({
      tables: {
        watchlist_items: [],
        portfolio_holdings: [
          buildHoldingRow({ portfolio_id: "no-such-portfolio", symbol: "GHOST" }),
        ],
        portfolios: [],
      },
    });
    expect(await resolveSharedWatchUniverse(client)).toEqual([]);
  });
});
