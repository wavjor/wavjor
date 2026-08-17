import "server-only";
import { serverEnv } from "@/lib/env.server";
import { formatRelativeTime } from "@/lib/utils";
import { mockAssets } from "@/lib/mock-assets-data";
import { fetchFmpJson, resolveCategory, toFmpSymbol } from "@/lib/market-data";
import { logProviderFallback } from "@/lib/provider-diagnostics";

export type NewsItem = {
  id: string;
  headline: string;
  source: string;
  url: string;
  imageUrl: string | null;
  /** Pre-formatted relative string ("3 hr ago") — computed once here via `formatRelativeTime`, same as `AlertRule.lastTriggered`, so callers never need a second date-parsing path for real vs. mock items. */
  publishedAt: string;
  /**
   * Ultimate Pass Part 5 §10-14 — the real, parseable ISO timestamp
   * `publishedAt` deliberately discards (it's pre-formatted for display).
   * `null` for the mock pool (no real publication instant to report) and
   * for any real item whose `publishedDate` FMP returned empty/unparseable.
   * Additive: every existing consumer of `NewsItem` predates this field and
   * never reads it — unlike `publishedAt`, this is for machine comparison
   * (novelty/"since" gates), never for display.
   */
  publishedAtIso: string | null;
  symbols: string[];
  /**
   * Additive (Research Engine Phase 2B) — `true` for every item drawn from
   * `MOCK_NEWS_POOL` (the illustrative fallback pool, `url: "#"`), `false`
   * for a real item mapped from an actual FMP response. Every existing
   * consumer of `NewsItem` predates this field and never reads it — it
   * changes no existing UI behavior, it only lets a new caller (the
   * Research Engine's news connector) distinguish real reporting from
   * illustrative fallback content, which this type previously had no way
   * to express at all.
   */
  isMock: boolean;
  /**
   * News Content Intelligence V1 — FMP's news schema carries a real `text`
   * field (confirmed live: a genuine 250-700 char lede/summary, not a full
   * article, but genuinely more than the headline) that this module
   * previously parsed as part of `FmpNewsEntry` and then silently
   * discarded when mapping to `NewsItem`. `event-intelligence`'s own prior
   * doc comments explicitly assumed no summary ever existed here — that
   * assumption was wrong, not a permanent constraint. `null` for the mock
   * pool (illustrative headlines only, never a fabricated summary) and for
   * any real item whose `text` FMP returned empty/missing.
   */
  summary: string | null;
};

/**
 * News access was plan-restricted (402) on every endpoint prior to the FMP
 * Starter upgrade. Production's `general-latest`/`stock-latest` feeds were
 * separately confirmed live post-upgrade (2026-08-11) — but also confirmed,
 * in that same check, to NOT filter by symbol despite accepting a `symbols`
 * param (AAPL/MSFT/BTC/GOOGL all returned the identical unrelated article
 * set from `stock-latest`). That is the bug this routing fixes.
 *
 * ROUTING FIX (2026-08-11): per FMP's own docs, the correctly-targeted
 * search endpoints are `news/stock`, `news/crypto`, `news/forex` (see
 * `symbolTargetedNewsUrl`) — `-latest` variants stay reserved for
 * `getLatestNews()`'s genuinely general, non-symbol-attributed feed only.
 * UNCONFIRMED against production at implementation time: whether the
 * current Starter tier actually includes these targeted search endpoints —
 * the local dev key (`.env.local`, a separate, lower/unverified tier from
 * production's Vercel-configured key) 402s on ALL news endpoints including
 * the already-production-confirmed `general-latest`, so it could not be
 * used to validate this locally; production itself was not queried with
 * this change (no push performed this phase). If the targeted endpoints
 * also 402 on production's actual tier, this code fails closed to the mock
 * pool exactly as before — never silently reverts to the unfiltered,
 * cross-symbol-contaminated `-latest` behavior. Even when a targeted
 * endpoint IS reachable, `filterRelevantEntries` still independently
 * verifies every article before it's treated as symbol-specific evidence —
 * never trust a targeted endpoint's own filtering blindly.
 *
 * The request/response field names below (`title`/`site`/`text`/`url`/
 * `image`/`publishedDate`/`symbol`) are FMP's documented, shared news
 * article schema, confirmed live for the `-latest` family; `news/stock`/
 * `news/crypto`/`news/forex` are assumed to share the same schema (FMP's
 * own convention across its news product family) but have not been
 * confirmed against a live response of their own.
 */
type FmpNewsEntry = {
  symbol?: string;
  publishedDate: string;
  title: string;
  site?: string;
  text?: string;
  url: string;
  image?: string | null;
};

/**
 * `fallbackSymbols` means two different things depending on the caller:
 * for `getLatestNews()` (general, non-targeted feed) it's `[]` — there is no
 * single app-facing identity to prefer, so the provider's own `entry.symbol`
 * (when present) is the best available attribution. For a symbol-targeted
 * fetch (`getNewsForSymbol()`/`getForexNews()`) it's `[normalized]` — the
 * exact app-facing symbol the request was made for — and by the time an
 * entry reaches this function it has ALREADY been verified via
 * `filterRelevantEntries()` to belong to that exact symbol. In that case
 * `fallbackSymbols` always wins over `entry.symbol`: FMP's own symbol field
 * is in ITS format, not the app's (`toFmpSymbol()` appends `USD`/`.IS` for
 * crypto/BIST — "BTC" becomes "BTCUSD", "THYAO" becomes "THYAO.IS"), so
 * using it here would leak a provider-native identity into the app's
 * domain (a news item requested for "BTC" ending up tagged `["BTCUSD"]`,
 * read downstream by `event-intelligence/entity-resolution.ts` as a
 * DIFFERENT entity than the user's real "BTC" holding — confirmed as the
 * root cause of a Phase 1 verification finding where BTC-derived event
 * evidence and BTCUSD-derived event evidence diverged in provenance).
 */
function mapFmpEntry(entry: FmpNewsEntry, fallbackSymbols: string[]): NewsItem {
  const trimmedSummary = entry.text?.trim();
  return {
    id: entry.url,
    headline: entry.title,
    source: entry.site || "Unknown",
    url: entry.url,
    imageUrl: entry.image || null,
    publishedAt: formatRelativeTime(entry.publishedDate),
    publishedAtIso: Number.isFinite(Date.parse(entry.publishedDate)) ? entry.publishedDate : null,
    symbols: fallbackSymbols.length > 0 ? fallbackSymbols : entry.symbol ? [entry.symbol] : [],
    isMock: false,
    summary: trimmedSummary && trimmedSummary.length > 0 ? trimmedSummary : null,
  };
}

/**
 * The relevance guard (Trust & Activity UX follow-up): even from a
 * symbol-targeted endpoint, only accept articles FMP itself attributes to
 * the exact requested symbol — never presented as symbol-specific evidence
 * otherwise. `expectedSymbol` is the FMP-formatted identifier the request
 * was made with (e.g. `"AAPL"`, `"BTCUSD"`), matched case-insensitively
 * against the article's own `symbol` field. An article with no `symbol` at
 * all (can legitimately happen on a targeted endpoint too) is rejected,
 * never assumed relevant.
 */
function filterRelevantEntries(entries: FmpNewsEntry[], expectedSymbol: string): FmpNewsEntry[] {
  const expected = expectedSymbol.toUpperCase();
  return entries.filter((entry) => entry.symbol?.toUpperCase() === expected);
}

async function fetchFmpNews(
  url: string,
  symbol?: string,
  endpointFamily = "news",
): Promise<FmpNewsEntry[] | null> {
  if (!serverEnv.VITE_FMP_API_KEY) return null;
  const data = await fetchFmpJson<FmpNewsEntry[]>(url, {
    endpointFamily,
    symbol,
    timeoutMs: 6000,
  });
  if (!data) return null;
  if (!Array.isArray(data)) {
    logProviderFallback({
      provider: "fmp",
      endpointFamily,
      category: "empty-response",
      symbol,
    });
    return null;
  }
  return data;
}

/**
 * Illustrative-only fallback pool, built once from `mockAssets[].news`
 * (already-existing per-asset mock headlines — no new mock dataset
 * invented). `url: "#"` marks these as non-navigable on purpose; a real
 * FMP item always has a real article URL.
 */
const MOCK_NEWS_POOL: NewsItem[] = mockAssets.flatMap((asset) =>
  asset.news.map((item): NewsItem => ({
    id: item.id,
    headline: item.headline,
    source: item.source,
    url: "#",
    imageUrl: null,
    publishedAt: item.publishedAt,
    publishedAtIso: null,
    symbols: [asset.symbol],
    isMock: true,
    summary: null,
  })),
);

function getMockLatestNews(limit: number): NewsItem[] {
  return MOCK_NEWS_POOL.slice(0, limit);
}

function getMockNewsForSymbol(symbol: string, limit: number): NewsItem[] {
  const upper = symbol.toUpperCase();
  return MOCK_NEWS_POOL.filter((item) => item.symbols.includes(upper)).slice(0, limit);
}

const LATEST_CACHE_TTL_MS = 150_000;
let latestCache: { data: NewsItem[]; expiresAt: number } | null = null;

/** Powers the Dashboard's News card and `/news`'s default (unfiltered) view. */
export async function getLatestNews(limit = 10): Promise<NewsItem[]> {
  const now = Date.now();
  if (latestCache && latestCache.expiresAt > now) {
    return latestCache.data.slice(0, limit);
  }

  const url = `https://financialmodelingprep.com/stable/news/general-latest?limit=${limit}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const entries = await fetchFmpNews(url);
  const data = entries ? entries.map((entry) => mapFmpEntry(entry, [])) : getMockLatestNews(limit);

  latestCache = { data, expiresAt: now + LATEST_CACHE_TTL_MS };
  return data;
}

const SYMBOL_CACHE_TTL_MS = 300_000;
const symbolCache = new Map<string, { data: NewsItem[]; expiresAt: number }>();

/**
 * The one place a symbol-targeted news URL is built — routes to FMP's
 * actually-targeted search endpoints (`news/stock`, `news/crypto`), never
 * the `-latest` feeds (see `FmpNewsEntry`'s doc comment for why). Reuses
 * `resolveCategory`/`toFmpSymbol` verbatim — the exact same asset-class
 * determination and symbol normalization `lib/market-data.ts` already uses
 * for quotes/historical prices, never a second classification.
 */
function symbolTargetedNewsUrl(
  fmpSymbol: string,
  category: ReturnType<typeof resolveCategory>,
  limit: number,
): { url: string; endpointFamily: string } {
  const path = category === "crypto" ? "crypto" : "stock";
  return {
    url: `https://financialmodelingprep.com/stable/news/${path}?symbols=${encodeURIComponent(fmpSymbol)}&limit=${limit}&apikey=${serverEnv.VITE_FMP_API_KEY}`,
    endpointFamily: `news-${path}`,
  };
}

/**
 * Powers Asset Detail's "Related news" panel. Mock fallback only ever
 * fires on a genuine provider failure (`entries === null`) — a successful
 * fetch that simply has no article FMP attributes to this symbol returns
 * an honest empty list, never mock and never an unrelated article
 * relabeled as relevant.
 */
export async function getNewsForSymbol(symbol: string, limit = 6): Promise<NewsItem[]> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return [];

  const now = Date.now();
  const cached = symbolCache.get(normalized);
  if (cached && cached.expiresAt > now) {
    return cached.data.slice(0, limit);
  }

  const category = resolveCategory(normalized);
  const fmpSymbol = toFmpSymbol(normalized, category);
  const { url, endpointFamily } = symbolTargetedNewsUrl(fmpSymbol, category, limit);
  const entries = await fetchFmpNews(url, normalized, endpointFamily);

  const data =
    entries === null
      ? getMockNewsForSymbol(normalized, limit)
      : filterRelevantEntries(entries, fmpSymbol).map((entry) => mapFmpEntry(entry, [normalized]));

  symbolCache.set(normalized, { data, expiresAt: now + SYMBOL_CACHE_TTL_MS });
  return data;
}

/**
 * Standalone — deliberately NOT wired into `getNewsForSymbol`'s dispatch.
 * Wavjor has no internal forex asset representation today (no
 * `AssetCategory` value, no portfolio/watchlist forex holdings — see
 * `toFmpSymbol`'s own doc comment), so there is no existing internal
 * symbol to normalize FROM the way `resolveCategory`/`toFmpSymbol` do for
 * every other asset class. `pair` must already be in FMP's own format
 * (e.g. `"EURUSD"`). Exists so the endpoint is real, tested, and ready the
 * moment a future phase adds real forex asset tracking — not speculative
 * dead code, just not yet a caller. No mock pool exists for forex
 * (`mockAssets` doesn't model it), so a provider failure here returns an
 * honest empty list rather than fabricating a fallback pool that was
 * never built.
 */
export async function getForexNews(pair: string, limit = 6): Promise<NewsItem[]> {
  const normalized = pair.trim().toUpperCase();
  if (!normalized) return [];

  const url = `https://financialmodelingprep.com/stable/news/forex?symbols=${encodeURIComponent(normalized)}&limit=${limit}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const entries = await fetchFmpNews(url, normalized, "news-forex");
  if (entries === null) return [];
  return filterRelevantEntries(entries, normalized).map((entry) =>
    mapFmpEntry(entry, [normalized]),
  );
}

const SEARCH_CACHE_TTL_MS = 60_000;
const searchCache = new Map<string, { data: NewsItem[]; expiresAt: number }>();

/**
 * Powers `/news`'s client-side symbol filter (via `/api/fmp/news`). A single
 * symbol reuses `getNewsForSymbol`'s own cache; multiple symbols are merged
 * here instead, since that combination is filter-specific and not worth
 * caching per-symbol individually.
 */
export async function searchNews(params: {
  symbols?: string[];
  limit?: number;
}): Promise<NewsItem[]> {
  const symbols = (params.symbols ?? [])
    .map((symbol) => symbol.trim().toUpperCase())
    .filter(Boolean);
  const limit = params.limit ?? 20;

  if (symbols.length === 0) {
    return getLatestNews(limit);
  }
  if (symbols.length === 1) {
    return getNewsForSymbol(symbols[0], limit);
  }

  const cacheKey = symbols.slice().sort().join(",");
  const now = Date.now();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data.slice(0, limit);
  }

  const perSymbolLimit = Math.max(1, Math.ceil(limit / symbols.length));
  const results = await Promise.all(
    symbols.map((symbol) => getNewsForSymbol(symbol, perSymbolLimit)),
  );
  const data = results.flat().slice(0, limit);

  searchCache.set(cacheKey, { data, expiresAt: now + SEARCH_CACHE_TTL_MS });
  return data;
}
