import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { createSupabaseMarketScannerRepository } from "@/features/market-scanner/repository";
import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Master Brain Phase 5.1 §2 — the initial, bounded, global symbol universe
 * for AssetState generation. Answers "which symbols does anyone actually
 * care about" (never "every symbol in the market"), built from real,
 * already-global sources — never a new provider fetch.
 *
 * TIER ORDER (per the Phase 5.1 activation review — an explicit priority,
 * not a single merged tracker-count ranking like `shared-watch-universe.ts`
 * uses for its own, differently-scoped purpose):
 * 1. Symbols currently HELD by any user (`portfolio_holdings`), ranked by
 *    distinct holder count.
 * 2. Symbols actively WATCHLISTED (`watchlist_items`, excluding anything
 *    already selected in tier 1), ranked by distinct watcher count.
 * 3. The highest-priority `global_candidates` — those that passed the
 *    scanner's own selective-enrichment filter (`enrichment !== null`),
 *    ranked by the magnitude of their real observed momentum.
 * 4. The remaining `global_candidates`, in the repository's own stable
 *    order, only if capacity remains.
 *
 * Ranking within tiers 1/2 by DISTINCT tracker count (never raw row count)
 * means one user holding/watching many symbols can only ever contribute
 * one vote per symbol — the same anti-domination discipline `shared-watch-
 * universe.ts` already established, reapplied here per-tier. Every tier's
 * sort has an explicit, deterministic tie-break (symbol, alphabetical) so
 * the cap boundary never churns between otherwise-equal candidates.
 *
 * Deduplicated (uppercased) and capped at `MAX_ASSET_STATE_UNIVERSE_SYMBOLS`
 * — one global symbol list per orchestration tick, never O(users), never
 * per-user. `one symbol → one AssetState` is enforced structurally by this
 * being the ONLY universe resolver `asset-state-production.ts` calls, and
 * by that production module never being invoked from a per-user path (see
 * `asset-intelligence/isolation.test.ts`'s production-wiring assertions).
 */

/** Mirrors `shared-watch-universe.ts`'s own bounded-read discipline. */
const MAX_UNIVERSE_ROWS = 500;

/**
 * PROVISIONAL_CALIBRATION_DEFAULT — an explicit initial-activation safety
 * cap (Phase 5.1 activation review), not a permanent product limit. Bounds
 * AssetState's own new `getHistoricalPricesForSymbol`/`getCompanyFundamentals`
 * fetch volume per orchestration tick to ~60 requests/hour worst case (20
 * symbols × ≤3 GLOBAL_MARKET_SCAN ticks/hour) — see the Phase 5.1 report's
 * PROVIDER_COST section for the exact calculation.
 */
export const MAX_ASSET_STATE_UNIVERSE_SYMBOLS = 20;

export type AssetStateUniverseResolution = {
  symbols: string[];
  /** Total distinct symbols across every tier, before the cap is applied. */
  eligibleBeforeCap: number;
  /** `eligibleBeforeCap - symbols.length` — how many real, eligible symbols this tick's cap excluded. */
  excludedByCap: number;
};

type RankedSymbol = { symbol: string; trackerCount: number };

function rankByDistinctTracker(trackersBySymbol: Map<string, Set<string>>): RankedSymbol[] {
  return Array.from(trackersBySymbol.entries())
    .map(([symbol, trackers]) => ({ symbol, trackerCount: trackers.size }))
    .sort((a, b) => {
      if (a.trackerCount !== b.trackerCount) return b.trackerCount - a.trackerCount;
      return a.symbol.localeCompare(b.symbol);
    });
}

async function resolveHeldSymbolsRanked(client: SupabaseClient<Database>): Promise<RankedSymbol[]> {
  const holdersBySymbol = new Map<string, Set<string>>();
  const holdings = await client
    .from("portfolio_holdings")
    .select("portfolio_id,symbol")
    .limit(MAX_UNIVERSE_ROWS);
  if (holdings.error) {
    throw new Error(`portfolio_holdings universe query failed: ${holdings.error.message}`);
  }
  const portfolioIds = Array.from(new Set((holdings.data ?? []).map((row) => row.portfolio_id)));
  if (portfolioIds.length === 0) return [];

  const portfolios = await client
    .from("portfolios")
    .select("id,user_id")
    .in("id", portfolioIds)
    .limit(MAX_UNIVERSE_ROWS);
  if (portfolios.error) {
    throw new Error(`portfolios universe query failed: ${portfolios.error.message}`);
  }
  const userByPortfolio = new Map((portfolios.data ?? []).map((row) => [row.id, row.user_id]));
  for (const row of holdings.data ?? []) {
    const userId = userByPortfolio.get(row.portfolio_id);
    if (!userId) continue;
    const upper = row.symbol.toUpperCase();
    const set = holdersBySymbol.get(upper) ?? new Set<string>();
    set.add(userId);
    holdersBySymbol.set(upper, set);
  }
  return rankByDistinctTracker(holdersBySymbol);
}

async function resolveWatchlistedSymbolsRanked(
  client: SupabaseClient<Database>,
): Promise<RankedSymbol[]> {
  const watchersBySymbol = new Map<string, Set<string>>();
  const watchlist = await client
    .from("watchlist_items")
    .select("user_id,symbol")
    .limit(MAX_UNIVERSE_ROWS);
  if (watchlist.error) {
    throw new Error(`watchlist_items universe query failed: ${watchlist.error.message}`);
  }
  for (const row of watchlist.data ?? []) {
    const upper = row.symbol.toUpperCase();
    const set = watchersBySymbol.get(upper) ?? new Set<string>();
    set.add(row.user_id);
    watchersBySymbol.set(upper, set);
  }
  return rankByDistinctTracker(watchersBySymbol);
}

function rankCandidatesByPriority(candidates: GlobalCandidateState[]): string[] {
  const enriched = candidates
    .filter((c) => c.enrichment !== null)
    .sort((a, b) => {
      const aMomentum = Math.abs(a.enrichment?.momentumPercent ?? 0);
      const bMomentum = Math.abs(b.enrichment?.momentumPercent ?? 0);
      if (aMomentum !== bMomentum) return bMomentum - aMomentum;
      return a.symbol.localeCompare(b.symbol);
    });
  const remaining = candidates.filter((c) => c.enrichment === null);
  return [...enriched, ...remaining].map((c) => c.symbol);
}

export async function resolveAssetStateUniverse(
  client: SupabaseClient<Database>,
): Promise<AssetStateUniverseResolution> {
  const seen = new Set<string>();
  const eligible: string[] = [];
  const add = (symbol: string) => {
    const upper = symbol.toUpperCase();
    if (seen.has(upper)) return;
    seen.add(upper);
    eligible.push(upper);
  };

  const [heldRanked, watchlistedRanked, marketScannerRepository] = await Promise.all([
    resolveHeldSymbolsRanked(client),
    resolveWatchlistedSymbolsRanked(client),
    Promise.resolve(createSupabaseMarketScannerRepository({ client, adminClient: client })),
  ]);

  for (const { symbol } of heldRanked) add(symbol);
  for (const { symbol } of watchlistedRanked) add(symbol);

  const candidates = await marketScannerRepository.listCandidates();
  for (const symbol of rankCandidatesByPriority(candidates)) add(symbol);

  const symbols = eligible.slice(0, MAX_ASSET_STATE_UNIVERSE_SYMBOLS);
  return {
    symbols,
    eligibleBeforeCap: eligible.length,
    excludedByCap: eligible.length - symbols.length,
  };
}
