import "server-only";
import { mockAssets, type AssetCategory } from "@/lib/mock-assets-data";
import { serverEnv } from "@/lib/env.server";

export type MarketQuote = {
  symbol: string;
  price: number;
  changePercent: number;
};

const ASSET_INDEX = new Map(mockAssets.map((asset) => [asset.symbol, asset]));

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { quote: MarketQuote; expiresAt: number }>();

/**
 * Wavjor's symbols are bare tickers (AAPL, BTC, THYAO); FMP expects a
 * different string per asset class. No "forex" branch — this app doesn't
 * have a currency-pair asset category (see AssetCategory) — but the
 * per-category shape makes adding one later a one-line change.
 */
function toFmpSymbol(symbol: string, category: AssetCategory): string {
  switch (category) {
    case "crypto":
      return `${symbol}USD`;
    case "bist":
      return `${symbol}.IS`;
    case "us-stock":
    case "etf":
    case "commodity":
    default:
      return symbol;
  }
}

type FmpQuoteResponse = {
  symbol: string;
  price: number;
  changePercentage: number;
}[];

/**
 * One request per symbol — FMP's current "stable" API rejects both
 * comma-separated multi-symbol quotes and the old batch-quote endpoint
 * with 402 Premium Query Parameter under a free-tier key (confirmed
 * against the live key this app uses, not assumed from docs). Symbols run
 * in parallel via `Promise.allSettled`, so one rejected/failed symbol (e.g.
 * a BIST ticker, also 402'd on this tier — see `toFmpSymbol`) never blocks
 * the others from resolving.
 */
async function fetchFmpQuotes(symbols: string[]): Promise<Map<string, MarketQuote>> {
  const result = new Map<string, MarketQuote>();
  if (!serverEnv.VITE_FMP_API_KEY || symbols.length === 0) {
    return result;
  }

  const settled = await Promise.allSettled(
    symbols.map(async (symbol) => {
      const asset = ASSET_INDEX.get(symbol);
      const fmpSymbol = toFmpSymbol(symbol, asset?.category ?? "us-stock");
      const url = `https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) return null;

      const data = (await response.json()) as FmpQuoteResponse;
      const entry = Array.isArray(data) ? data[0] : null;
      if (!entry || typeof entry.price !== "number") return null;

      return {
        symbol,
        quote: {
          symbol,
          price: entry.price,
          changePercent: Number(entry.changePercentage) || 0,
        } satisfies MarketQuote,
      };
    }),
  );

  for (const outcome of settled) {
    // Network error, timeout, non-2xx (quota/rate-limit/unsupported
    // symbol), malformed JSON — all land here as "no real quote for this
    // symbol," handled per-symbol by the caller's fallback, not thrown.
    if (outcome.status === "fulfilled" && outcome.value) {
      result.set(outcome.value.symbol, outcome.value.quote);
    }
  }

  return result;
}

/** Stable within a request, drifts every 5 minutes of real time — the fallback used when FMP has no quote for a symbol (missing/invalid key, quota exhausted, symbol not found). */
function getSimulatedQuote(symbol: string): MarketQuote | null {
  const asset = ASSET_INDEX.get(symbol);
  if (!asset) return null;

  const JITTER_BUCKET_MS = 5 * 60_000;
  const JITTER_RANGE = 0.006;
  const bucket = Math.floor(Date.now() / JITTER_BUCKET_MS);
  let hash = bucket;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) | 0;
  }
  const normalized = (Math.sin(hash) + 1) / 2;
  const jitter = (normalized * 2 - 1) * JITTER_RANGE;

  return {
    symbol: asset.symbol,
    price: asset.price * (1 + jitter),
    changePercent: asset.changePercent + jitter * 100,
  };
}

/**
 * The Market Data Service — real quotes from Financial Modeling Prep, with
 * a 60s in-memory cache (per server process; resets on cold start on
 * serverless, which is an acceptable tradeoff for a quota-saving cache, not
 * a correctness requirement) and a graceful fallback to simulated pricing
 * for any symbol FMP couldn't resolve (missing/invalid key, quota
 * exhausted, network failure, or an unrecognized symbol). Callers never see
 * an exception from this module — worst case, a symbol resolves to its
 * simulated quote instead of a real one.
 *
 * `server-only`: this file must never be imported from a "use client"
 * module (the FMP key would either leak into the browser bundle or, since
 * it's not `NEXT_PUBLIC_`-prefixed, silently resolve to `undefined` there).
 * Client code reaches this through `/api/market-data` instead — see
 * `src/app/api/market-data/route.ts` and `src/hooks/use-live-portfolio.ts`.
 */
export async function getQuotes(symbols: string[]): Promise<Map<string, MarketQuote>> {
  const unique = Array.from(new Set(symbols));
  const result = new Map<string, MarketQuote>();
  const now = Date.now();
  const toFetch: string[] = [];

  for (const symbol of unique) {
    const cached = cache.get(symbol);
    if (cached && cached.expiresAt > now) {
      result.set(symbol, cached.quote);
    } else {
      toFetch.push(symbol);
    }
  }

  if (toFetch.length > 0) {
    const fetched = await fetchFmpQuotes(toFetch);
    for (const symbol of toFetch) {
      const quote = fetched.get(symbol) ?? getSimulatedQuote(symbol);
      if (quote) {
        result.set(symbol, quote);
        cache.set(symbol, { quote, expiresAt: now + CACHE_TTL_MS });
      }
    }
  }

  return result;
}

export async function getQuote(symbol: string): Promise<MarketQuote | null> {
  const quotes = await getQuotes([symbol]);
  return quotes.get(symbol) ?? null;
}
