import { describe, expect, it } from "vitest";
import {
  MAX_ASSET_STATE_UNIVERSE_SYMBOLS,
  resolveAssetStateUniverse,
} from "@/features/background-orchestration/asset-state-universe";

type FakeData = {
  holdings: { portfolio_id: string; symbol: string }[];
  portfolios: { id: string; user_id: string }[];
  watchlist: { user_id: string; symbol: string }[];
  candidates: { symbol: string; enrichment: { momentumPercent: number | null } | null }[];
};

/**
 * Master Brain Phase 5.1 §2 — proves the universe resolver's tiered
 * priority (held > watchlisted > highest-priority candidates > remaining
 * candidates), its bounded cap, and its per-tier deterministic ranking.
 * The fake client mirrors the minimal PostgREST surface the resolver's own
 * four queries need.
 */
function fakeClient(data: FakeData) {
  const table = (name: string) => {
    if (name === "portfolio_holdings") {
      return {
        select: () => ({ limit: async () => ({ data: data.holdings, error: null }) }),
      };
    }
    if (name === "portfolios") {
      return {
        select: () => ({
          in: () => ({ limit: async () => ({ data: data.portfolios, error: null }) }),
        }),
      };
    }
    if (name === "watchlist_items") {
      return {
        select: () => ({ limit: async () => ({ data: data.watchlist, error: null }) }),
      };
    }
    if (name === "global_candidates") {
      return {
        select: () => ({
          order: () => ({
            limit: async () => ({
              data: data.candidates.map((c) => ({ payload: c })),
              error: null,
            }),
          }),
        }),
      };
    }
    throw new Error(`unexpected table ${name}`);
  };
  return { from: table } as unknown as Parameters<typeof resolveAssetStateUniverse>[0];
}

describe("resolveAssetStateUniverse — tiered priority", () => {
  it("held symbols come before watchlisted symbols, which come before candidates", async () => {
    const client = fakeClient({
      holdings: [{ portfolio_id: "p1", symbol: "AAPL" }],
      portfolios: [{ id: "p1", user_id: "u1" }],
      watchlist: [{ user_id: "u2", symbol: "MSFT" }],
      candidates: [{ symbol: "TSLA", enrichment: null }],
    });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols).toEqual(["AAPL", "MSFT", "TSLA"]);
  });

  it("within the held tier, symbols with more distinct holders rank first", async () => {
    const client = fakeClient({
      holdings: [
        { portfolio_id: "p1", symbol: "AAPL" },
        { portfolio_id: "p2", symbol: "MSFT" },
        { portfolio_id: "p3", symbol: "MSFT" },
      ],
      portfolios: [
        { id: "p1", user_id: "u1" },
        { id: "p2", user_id: "u2" },
        { id: "p3", user_id: "u3" },
      ],
      watchlist: [],
      candidates: [],
    });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols).toEqual(["MSFT", "AAPL"]);
  });

  it("one user holding many different symbols contributes only one tracker vote per symbol — never crowds out multi-holder symbols", async () => {
    const client = fakeClient({
      holdings: [
        { portfolio_id: "p1", symbol: "SOLO1" },
        { portfolio_id: "p1", symbol: "SOLO2" },
        { portfolio_id: "p2", symbol: "SHARED" },
        { portfolio_id: "p3", symbol: "SHARED" },
      ],
      portfolios: [
        { id: "p1", user_id: "u1" },
        { id: "p2", user_id: "u2" },
        { id: "p3", user_id: "u3" },
      ],
      watchlist: [],
      candidates: [],
    });
    const result = await resolveAssetStateUniverse(client);
    // SHARED (2 distinct holders) ranks ahead of either single-holder symbol.
    expect(result.symbols[0]).toBe("SHARED");
  });

  it("candidates with real enrichment (higher momentum first) rank ahead of un-enriched candidates", async () => {
    const client = fakeClient({
      holdings: [],
      portfolios: [],
      watchlist: [],
      candidates: [
        { symbol: "FLAT", enrichment: null },
        { symbol: "BIGMOVE", enrichment: { momentumPercent: 12 } },
        { symbol: "SMALLMOVE", enrichment: { momentumPercent: 2 } },
      ],
    });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols).toEqual(["BIGMOVE", "SMALLMOVE", "FLAT"]);
  });

  it("deduplicates a symbol that appears in multiple tiers, keeping only its highest-priority placement", async () => {
    const client = fakeClient({
      holdings: [{ portfolio_id: "p1", symbol: "AAPL" }],
      portfolios: [{ id: "p1", user_id: "u1" }],
      watchlist: [{ user_id: "u2", symbol: "AAPL" }],
      candidates: [{ symbol: "AAPL", enrichment: { momentumPercent: 5 } }],
    });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols).toEqual(["AAPL"]);
    expect(result.eligibleBeforeCap).toBe(1);
  });
});

describe("resolveAssetStateUniverse — cap and observability", () => {
  it("caps the union at MAX_ASSET_STATE_UNIVERSE_SYMBOLS and reports eligible/excluded counts", async () => {
    const manyCandidates = Array.from(
      { length: MAX_ASSET_STATE_UNIVERSE_SYMBOLS + 15 },
      (_, i) => ({
        symbol: `SYM${i}`,
        enrichment: null,
      }),
    );
    const client = fakeClient({
      holdings: [],
      portfolios: [],
      watchlist: [],
      candidates: manyCandidates,
    });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols.length).toBe(MAX_ASSET_STATE_UNIVERSE_SYMBOLS);
    expect(result.eligibleBeforeCap).toBe(manyCandidates.length);
    expect(result.excludedByCap).toBe(manyCandidates.length - MAX_ASSET_STATE_UNIVERSE_SYMBOLS);
  });

  it("no eligible symbols excludes nothing — excludedByCap is honestly 0", async () => {
    const client = fakeClient({ holdings: [], portfolios: [], watchlist: [], candidates: [] });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols).toEqual([]);
    expect(result.excludedByCap).toBe(0);
  });

  it("the resolver takes no userId — same output regardless of how many times it's called", async () => {
    const client = fakeClient({
      holdings: [],
      portfolios: [],
      watchlist: [],
      candidates: [{ symbol: "TSLA", enrichment: null }],
    });
    const first = await resolveAssetStateUniverse(client);
    const second = await resolveAssetStateUniverse(client);
    expect(first.symbols).toEqual(second.symbols);
  });

  it("ranking is deterministic at a tie — same tracker count breaks alphabetically, never by insertion order", async () => {
    const client = fakeClient({
      holdings: [
        { portfolio_id: "p1", symbol: "ZETA" },
        { portfolio_id: "p2", symbol: "ALPHA" },
      ],
      portfolios: [
        { id: "p1", user_id: "u1" },
        { id: "p2", user_id: "u2" },
      ],
      watchlist: [],
      candidates: [],
    });
    const result = await resolveAssetStateUniverse(client);
    expect(result.symbols).toEqual(["ALPHA", "ZETA"]);
  });
});
