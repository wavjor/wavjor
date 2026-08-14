import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { getQuotes, type MarketQuote } from "@/lib/market-data";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { PersonalSummaryInput } from "@/features/personal-intelligence/types";

/**
 * Background User Pipeline Wiring — the SESSIONLESS core of "load this
 * user's real financial context." `getServerPersonalSummaryInput()`
 * (`service.ts`) is now a thin authenticated wrapper over
 * `loadPersonalSummaryInputForUser()` below: the cookie-bound web flow and
 * the trusted background flow share ONE implementation of the portfolio/
 * watchlist/holdings queries and live re-pricing — never two parallel
 * copies of the same financial data logic.
 *
 * Trust model: `client` is a TRUSTED, server-constructed Supabase client —
 * either the request's own RLS-scoped client (web flow, where RLS
 * additionally guards every row) or the service-role client (background
 * flow, where RLS is bypassed). Because the service-role client sees every
 * user's rows, EVERY query in this module is explicitly scoped by the
 * target `userId` — isolation never relies on RLS alone here, and no
 * function ever loads "all users then filters."
 *
 * Failure model: unlike the historical web behavior (a failed query
 * silently produced an empty portfolio), every query error THROWS — a
 * temporarily unavailable user context must surface as a retryable
 * failure, never masquerade as "this user holds nothing."
 */

/** Any trusted, server-constructed Supabase client (RLS-scoped request client or service-role admin client). */
export type TrustedSupabaseClient = SupabaseClient<Database>;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `user_id` columns are uuid — anything else can never match a real user and is rejected before any query runs (fail closed on malformed input). */
export function isValidUserId(userId: string): boolean {
  return UUID_PATTERN.test(userId);
}

/**
 * Deterministic existence check against `profiles` (the auth-mirroring
 * table every user-owned row references). `false` is a definitive "this
 * user does not exist" — a query failure throws instead, so an outage can
 * never be misread as a deleted user.
 */
export async function userProfileExists(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<boolean> {
  const { data, error } = await client.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (error) throw new Error(`profiles existence check failed: ${error.message}`);
  return data !== null;
}

/** Hard ceiling on rows read per user — same bounded-read discipline as every engine repository. */
const MAX_BOUNDED_ROWS = 500;

/**
 * The user's tracked symbol universe (owned + watchlisted), uppercase,
 * deduped, sorted — the cheap symbols-only read bootstrap scheduling needs
 * (no quotes, no re-pricing, no full context build).
 */
export async function listTrackedSymbolsForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<string[]> {
  const [watchlistResult, portfolioResult] = await Promise.all([
    client.from("watchlist_items").select("symbol").eq("user_id", userId).limit(MAX_BOUNDED_ROWS),
    client.from("portfolios").select("id").eq("user_id", userId).limit(MAX_BOUNDED_ROWS),
  ]);
  if (watchlistResult.error) {
    throw new Error(`watchlist_items symbol query failed: ${watchlistResult.error.message}`);
  }
  if (portfolioResult.error) {
    throw new Error(`portfolios query failed: ${portfolioResult.error.message}`);
  }

  const symbols = new Set<string>(
    (watchlistResult.data ?? []).map((row) => row.symbol.toUpperCase()),
  );
  const portfolioIds = (portfolioResult.data ?? []).map((row) => row.id);
  if (portfolioIds.length > 0) {
    const holdingsResult = await client
      .from("portfolio_holdings")
      .select("symbol")
      .in("portfolio_id", portfolioIds)
      .limit(MAX_BOUNDED_ROWS);
    if (holdingsResult.error) {
      throw new Error(`portfolio_holdings symbol query failed: ${holdingsResult.error.message}`);
    }
    for (const row of holdingsResult.data ?? []) symbols.add(row.symbol.toUpperCase());
  }
  return Array.from(symbols).sort();
}

/** Matches `hooks/use-live-portfolio.ts`'s/`features/ai-chat/actions.ts`'s own USDTRY fallback baseline. */
export const FALLBACK_USDTRY = 34.5;

/**
 * The shared core loader: one specific user's real holdings/cash/watchlist
 * from their own database rows, re-priced live via the exact same
 * `getQuotes()` path the web flow uses. Empty portfolio and empty
 * watchlist are VALID results, not errors; a failed query throws (see
 * module doc comment). The caller is responsible for having established
 * that `userId` refers to a real, existing user.
 */
export async function loadPersonalSummaryInputForUser(
  userId: string,
  client: TrustedSupabaseClient,
): Promise<PersonalSummaryInput> {
  const [portfolioResult, watchlistResult] = await Promise.all([
    client
      .from("portfolios")
      .select("id, cash_balance")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1),
    client.from("watchlist_items").select("symbol").eq("user_id", userId).limit(MAX_BOUNDED_ROWS),
  ]);
  if (portfolioResult.error) {
    throw new Error(`portfolios query failed: ${portfolioResult.error.message}`);
  }
  if (watchlistResult.error) {
    throw new Error(`watchlist_items query failed: ${watchlistResult.error.message}`);
  }

  const activePortfolio = portfolioResult.data?.[0] ?? null;
  const watchlistSymbols = (watchlistResult.data ?? []).map((row) => row.symbol);

  let storedHoldings: PortfolioHolding[] = [];
  let cashBalance = 0;

  if (activePortfolio) {
    cashBalance = Number(activePortfolio.cash_balance);
    const holdingsResult = await client
      .from("portfolio_holdings")
      .select("*")
      .eq("portfolio_id", activePortfolio.id);
    if (holdingsResult.error) {
      throw new Error(`portfolio_holdings query failed: ${holdingsResult.error.message}`);
    }

    storedHoldings = (holdingsResult.data ?? []).map((row) =>
      buildHolding({
        symbol: row.symbol,
        name: row.name,
        shares: Number(row.quantity),
        avgPrice: Number(row.purchase_price),
        currentPrice: Number(row.current_price),
        currency: row.currency,
        assetType: row.asset_type,
        costBasisEstimated: Boolean(row.cost_basis_estimated),
      }),
    );
  }

  const needsUsdTry = storedHoldings.some((holding) => holding.currency === "TRY");
  const quoteSymbols = Array.from(
    new Set([
      ...storedHoldings.map((holding) => holding.symbol),
      ...(needsUsdTry ? ["USDTRY"] : []),
    ]),
  );
  const quotes =
    quoteSymbols.length > 0 ? await getQuotes(quoteSymbols) : new Map<string, MarketQuote>();

  const holdings = storedHoldings.map((holding) =>
    buildHolding({
      symbol: holding.symbol,
      name: holding.name,
      shares: holding.shares,
      avgPrice: holding.avgPrice,
      currentPrice: quotes.get(holding.symbol)?.price ?? holding.currentPrice,
      currency: holding.currency,
      assetType: holding.assetType,
      costBasisEstimated: holding.costBasisEstimated,
    }),
  );

  return {
    holdings,
    cashBalance,
    exchangeRates: { TRY: quotes.get("USDTRY")?.price ?? FALLBACK_USDTRY },
    watchlistSymbols,
  };
}
