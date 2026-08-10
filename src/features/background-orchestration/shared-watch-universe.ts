import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Shared Cheap Watch activation — the missing piece `scheduleSharedCheapWatch()`
 * always needed but never had: WHICH symbols to watch. Answers "the union
 * of every symbol any user currently tracks (watchlist or holding),
 * ranked by how many distinct users care about it, bounded" — the exact
 * same symbol-first affinity query shape `fanout.ts`'s `AffinityProvider`
 * already uses (this module is its mirror image: that one answers "who
 * cares about these symbols?", this one answers "which symbols does
 * anyone care about?"). No new SQL function, no migration — two bounded
 * PostgREST reads + one join-through-portfolios read, aggregated in JS,
 * identical shape to `createSupabaseAffinityProvider`.
 *
 * Ranking by distinct-tracker count (not insertion order or alphabetical)
 * maximizes fanout value per FMP call: a symbol 50 users watch is more
 * worth spending one cheap-watch quote on than a symbol only one user
 * added months ago. Bounded at `MAX_SHARED_WATCH_SYMBOLS` — cheap watch
 * costs one FMP request per symbol (this FMP plan has no working batch
 * endpoint), so this cap is the one lever that keeps "cheap" honest.
 * Operational tuning, not a locked constant.
 */

/** Same bounded-read discipline as every other repository query in this codebase. */
const MAX_UNIVERSE_ROWS = 500;

/** V1 cap on symbols fed into one shared cheap-watch job — one FMP request per symbol, so this directly bounds that job's worst-case provider cost. Raise freely as real tracked-symbol volume grows; nothing else in the architecture assumes this exact number. */
export const MAX_SHARED_WATCH_SYMBOLS = 50;

/**
 * Bounded, read-only, injectable-client resolver — mirrors
 * `createSupabaseAffinityProvider`'s two-query-plus-join shape exactly.
 * Throws on genuine query failure (never silently returns an empty/wrong
 * universe on an outage) — the caller (`service.ts`) decides how to
 * degrade. An empty result (no rows anywhere) is a valid, honest `[]`,
 * not an error.
 */
export async function resolveSharedWatchUniverse(
  client: SupabaseClient<Database>,
): Promise<string[]> {
  const trackersBySymbol = new Map<string, Set<string>>();
  const addTracker = (symbol: string, userId: string) => {
    const upper = symbol.toUpperCase();
    const set = trackersBySymbol.get(upper) ?? new Set<string>();
    set.add(userId);
    trackersBySymbol.set(upper, set);
  };

  const watchlist = await client
    .from("watchlist_items")
    .select("user_id,symbol")
    .limit(MAX_UNIVERSE_ROWS);
  if (watchlist.error) {
    throw new Error(`watchlist_items universe query failed: ${watchlist.error.message}`);
  }
  for (const row of watchlist.data ?? []) addTracker(row.symbol, row.user_id);

  const holdings = await client
    .from("portfolio_holdings")
    .select("portfolio_id,symbol")
    .limit(MAX_UNIVERSE_ROWS);
  if (holdings.error) {
    throw new Error(`portfolio_holdings universe query failed: ${holdings.error.message}`);
  }
  const portfolioIds = Array.from(new Set((holdings.data ?? []).map((row) => row.portfolio_id)));
  if (portfolioIds.length > 0) {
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
      if (userId) addTracker(row.symbol, userId);
    }
  }

  return Array.from(trackersBySymbol.entries())
    .sort(([symbolA, trackersA], [symbolB, trackersB]) => {
      if (trackersA.size !== trackersB.size) return trackersB.size - trackersA.size;
      return symbolA.localeCompare(symbolB);
    })
    .slice(0, MAX_SHARED_WATCH_SYMBOLS)
    .map(([symbol]) => symbol);
}
