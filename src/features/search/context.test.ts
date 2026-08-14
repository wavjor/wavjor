import { describe, expect, it } from "vitest";
import { enrichSearchResults } from "@/features/search/context";
import type { AssetSearchResult } from "@/lib/market-data";

const RESULTS: AssetSearchResult[] = [
  { symbol: "AAPL", name: "Apple Inc.", currency: "USD", category: "us-stock" },
  { symbol: "NVDA", name: "NVIDIA Corp.", currency: "USD", category: "us-stock" },
  { symbol: "SOL", name: "Solana", currency: "USD", category: "crypto" },
];

describe("enrichSearchResults", () => {
  it("marks owned, watchlisted, opportunity, and radar status independently per symbol", () => {
    const enriched = enrichSearchResults(RESULTS, {
      ownedSymbols: new Set(["AAPL"]),
      watchlistedSymbols: new Set(["NVDA"]),
      opportunitySymbols: new Set(["NVDA"]),
      activeRadarSymbols: new Set(["SOL"]),
    });

    expect(enriched[0]).toMatchObject({
      symbol: "AAPL",
      owned: true,
      watchlisted: false,
      hasActiveOpportunity: false,
      hasActiveRadarSituation: false,
    });
    expect(enriched[1]).toMatchObject({
      symbol: "NVDA",
      owned: false,
      watchlisted: true,
      hasActiveOpportunity: true,
      hasActiveRadarSituation: false,
    });
    expect(enriched[2]).toMatchObject({
      symbol: "SOL",
      owned: false,
      watchlisted: false,
      hasActiveOpportunity: false,
      hasActiveRadarSituation: true,
    });
  });

  it("a symbol with no relationship at all gets every flag false, never guessed true", () => {
    const enriched = enrichSearchResults([RESULTS[0]], {
      ownedSymbols: new Set(),
      watchlistedSymbols: new Set(),
      opportunitySymbols: new Set(),
      activeRadarSymbols: new Set(),
    });
    expect(enriched[0]).toMatchObject({
      owned: false,
      watchlisted: false,
      hasActiveOpportunity: false,
      hasActiveRadarSituation: false,
    });
  });

  it("preserves every original search-result field (symbol/name/currency/category)", () => {
    const enriched = enrichSearchResults(RESULTS, {
      ownedSymbols: new Set(),
      watchlistedSymbols: new Set(),
      opportunitySymbols: new Set(),
      activeRadarSymbols: new Set(),
    });
    expect(enriched[0].name).toBe("Apple Inc.");
    expect(enriched[0].category).toBe("us-stock");
  });
});
