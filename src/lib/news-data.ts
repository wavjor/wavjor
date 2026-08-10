import "server-only";
import { serverEnv } from "@/lib/env.server";
import { formatRelativeTime } from "@/lib/utils";
import { mockAssets } from "@/lib/mock-assets-data";
import { fetchFmpJson } from "@/lib/market-data";
import { logProviderFallback } from "@/lib/provider-diagnostics";

export type NewsItem = {
  id: string;
  headline: string;
  source: string;
  url: string;
  imageUrl: string | null;
  /** Pre-formatted relative string ("3 hr ago") — computed once here via `formatRelativeTime`, same as `AlertRule.lastTriggered`, so callers never need a second date-parsing path for real vs. mock items. */
  publishedAt: string;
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
};

/**
 * CONFIRMED LIVE (2026-07-31, against this project's actual FMP key): every
 * news endpoint on FMP's current "stable" API — `news/stock-latest`,
 * `news/general-latest`, `news/crypto-latest` — returns 402 "Restricted
 * Endpoint... not available under your current subscription"; the legacy
 * `/v3/stock_news` returns 403 "Legacy Endpoint... no longer supported".
 * Unlike the *partial* 402s documented in `market-data.ts` (some ETFs, BIST,
 * USDTRY), this is a full category block — every real fetch below will fail
 * and fall through to the mock pool until the FMP plan is upgraded. Kept as
 * real integration code anyway (same tradeoff as this file's sibling) so it
 * activates with zero code changes the moment access is granted.
 *
 * The request/response field names below (`title`/`site`/`text`/`url`/
 * `image`/`publishedDate`/`symbol`) are FMP's documented news schema, but
 * — unlike every other shape in `market-data.ts` — could NOT be confirmed
 * against a live 200 response (the endpoint is blocked). Treat as
 * best-effort, not verified, until this plan gains access and the actual
 * response shape can be checked.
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

function mapFmpEntry(entry: FmpNewsEntry, fallbackSymbols: string[]): NewsItem {
  return {
    id: entry.url,
    headline: entry.title,
    source: entry.site || "Unknown",
    url: entry.url,
    imageUrl: entry.image || null,
    publishedAt: formatRelativeTime(entry.publishedDate),
    symbols: entry.symbol ? [entry.symbol] : fallbackSymbols,
    isMock: false,
  };
}

async function fetchFmpNews(url: string, symbol?: string): Promise<FmpNewsEntry[] | null> {
  if (!serverEnv.VITE_FMP_API_KEY) return null;
  const data = await fetchFmpJson<FmpNewsEntry[]>(url, {
    endpointFamily: "news",
    symbol,
    timeoutMs: 6000,
  });
  if (!data) return null;
  if (!Array.isArray(data)) {
    logProviderFallback({
      provider: "fmp",
      endpointFamily: "news",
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
    symbols: [asset.symbol],
    isMock: true,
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

/** Powers Asset Detail's "Related news" panel. */
export async function getNewsForSymbol(symbol: string, limit = 6): Promise<NewsItem[]> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return [];

  const now = Date.now();
  const cached = symbolCache.get(normalized);
  if (cached && cached.expiresAt > now) {
    return cached.data.slice(0, limit);
  }

  const url = `https://financialmodelingprep.com/stable/news/stock-latest?symbols=${encodeURIComponent(normalized)}&limit=${limit}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const entries = await fetchFmpNews(url, normalized);
  const data = entries
    ? entries.map((entry) => mapFmpEntry(entry, [normalized]))
    : getMockNewsForSymbol(normalized, limit);

  symbolCache.set(normalized, { data, expiresAt: now + SYMBOL_CACHE_TTL_MS });
  return data;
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
