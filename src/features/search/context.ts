import type { AssetSearchResult } from "@/lib/market-data";

/**
 * Holdings/Watchlist/Search V1 (10.8) — enriches a raw search result with
 * this user's real relationship to the symbol. Pure, zero I/O: the caller
 * supplies already-loaded sets (holdings/watchlist symbols the caller
 * already has from the same request — e.g. `HumanActionWiringContext`,
 * Radar's own `listSituations`) rather than this module re-querying
 * anything. Never claims "owned"/"watchlisted"/"has an active opportunity"
 * from a guess — each flag is a direct membership check against real,
 * already-loaded state.
 */

export type SearchResultContext = AssetSearchResult & {
  owned: boolean;
  watchlisted: boolean;
  hasActiveOpportunity: boolean;
  hasActiveRadarSituation: boolean;
};

export function enrichSearchResults(
  results: AssetSearchResult[],
  context: {
    ownedSymbols: ReadonlySet<string>;
    watchlistedSymbols: ReadonlySet<string>;
    opportunitySymbols: ReadonlySet<string>;
    activeRadarSymbols: ReadonlySet<string>;
  },
): SearchResultContext[] {
  return results.map((result) => {
    const symbol = result.symbol.toUpperCase();
    return {
      ...result,
      owned: context.ownedSymbols.has(symbol),
      watchlisted: context.watchlistedSymbols.has(symbol),
      hasActiveOpportunity: context.opportunitySymbols.has(symbol),
      hasActiveRadarSituation: context.activeRadarSymbols.has(symbol),
    };
  });
}
