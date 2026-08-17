import "server-only";
import { mockAssets, type AssetCategory } from "@/lib/mock-assets-data";
import { serverEnv } from "@/lib/env.server";
import { trackFmpCall } from "@/lib/fmp-usage";
import {
  classifyProviderFetchError,
  classifyProviderResponseStatus,
  logProviderFallback,
  type ProviderFailureCategory,
} from "@/lib/provider-diagnostics";

/**
 * Applied to every real FMP `fetch()` call in this file via Next's `next.
 * revalidate` — the App Router's persistent Data Cache, which (unlike the
 * hand-rolled in-memory Maps below) survives across separate serverless
 * invocations/cold starts. It's a quota safety net layered UNDER the
 * per-function in-memory caches, not a replacement for them: those still
 * govern actual UI freshness (e.g. a 60s quote cache) within a warm
 * process; this just guarantees no *symbol/query* ever reaches FMP more
 * than once per 10 minutes even across process boundaries.
 */
export const FMP_REVALIDATE_SECONDS = 600;

export type MarketSentiment = "bullish" | "neutral" | "bearish";

export type MarketQuote = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  currency: "USD" | "TRY";
  sentiment: MarketSentiment;
  /**
   * Additive (Research Engine Phase 2B) — `false` only for a quote actually
   * returned by a real FMP response; `true` for every simulated/baseline
   * fallback path in this file (`getSimulatedQuote`, `POPULAR_SIMULATED_BASELINE`,
   * `INDEX_SIMULATED_BASELINE`). Every existing consumer of `MarketQuote`
   * predates this field and never reads it — it changes no existing
   * behavior, it only lets a new caller (the Research Engine's market-data
   * connector) distinguish real data from a graceful fallback, which this
   * type previously had no way to express at all.
   */
  isSimulated: boolean;
};

export type AssetSearchResult = {
  symbol: string;
  name: string;
  currency: "USD" | "TRY";
  /** "crypto" or "us-stock" only for live FMP results (inferred from FMP's `exchange` field — confirmed "CRYPTO" for crypto, anything else defaults to equity-like); `mockAssets` matches carry their real category. Good enough to pick the right `asset_type`/quote-symbol handling — see `toFmpSymbol`/`CATEGORY_TO_ASSET_TYPE`. */
  category: AssetCategory;
};

const ASSET_INDEX = new Map(mockAssets.map((asset) => [asset.symbol, asset]));

/**
 * A bare symbol alone is ambiguous — "SOL" is Solana to this app, but a
 * real NYSE-listed stock ("Emeren Group") to FMP's search (confirmed
 * live), so defaulting an unrecognized symbol to "us-stock" would silently
 * fetch the wrong asset's price for any crypto major not already in
 * `mockAssets`. `resolveCategory` checks, in order: `mockAssets`'s real
 * category, then this known-crypto-majors allowlist, then "us-stock".
 * Display names double as `searchSymbols`'s crypto-seeding source (see
 * `matchKnownCrypto`) — FMP's `/stable/search-symbol` doesn't index crypto
 * pairs at all (confirmed live: querying "SOL" or "Solana" never returns
 * Solana, only unrelated `SOL*`-prefixed stocks/ETFs), so this allowlist is
 * the only way these symbols are ever findable by search.
 */
const KNOWN_CRYPTO_NAMES: Record<string, string> = {
  BTC: "Bitcoin",
  ETH: "Ethereum",
  SOL: "Solana",
  XRP: "XRP",
  BNB: "BNB",
  ADA: "Cardano",
  DOGE: "Dogecoin",
  MATIC: "Polygon",
  DOT: "Polkadot",
  AVAX: "Avalanche",
  LTC: "Litecoin",
  LINK: "Chainlink",
  TRX: "TRON",
  SHIB: "Shiba Inu",
  UNI: "Uniswap",
};
const KNOWN_CRYPTO_SYMBOLS = new Set(Object.keys(KNOWN_CRYPTO_NAMES));

/** Exported so other server-only modules (e.g. `news-data.ts`'s symbol-specific news routing) reuse the SAME asset-class determination — never a second, parallel classification. */
export function resolveCategory(symbol: string): AssetCategory {
  const known = ASSET_INDEX.get(symbol)?.category;
  if (known) return known;
  if (KNOWN_CRYPTO_SYMBOLS.has(symbol.toUpperCase())) return "crypto";
  return "us-stock";
}

function currencyForCategory(category: AssetCategory): "USD" | "TRY" {
  return category === "bist" ? "TRY" : "USD";
}

export function deriveSentiment(changePercent: number): MarketSentiment {
  if (changePercent >= 1.5) return "bullish";
  if (changePercent <= -1.5) return "bearish";
  return "neutral";
}

/**
 * Real US (NYSE/NASDAQ) regular-session status, derived from the actual
 * current time in America/New_York — replaces a hardcoded "always open"
 * constant. Weekday + 9:30-16:00 ET only: there's no holiday calendar here,
 * so the small number of NYSE holidays per year won't be reflected. That's
 * an honest gap, not a fabrication — every input this uses (the real clock)
 * is genuine, unlike the constant it replaces.
 */
export function isUsMarketSessionOpen(now: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);

  if (weekday === "Sat" || weekday === "Sun") return false;

  const minutesSinceMidnight = (hour % 24) * 60 + minute;
  return minutesSinceMidnight >= 9 * 60 + 30 && minutesSinceMidnight < 16 * 60;
}

/** No AI model — a deterministic 0-100 score from real change%/volume: 50 baseline, momentum swings it up to ±35, high volume adds a small confidence nudge. Exported for reuse by the Asset Detail page's "AI Analysis" tab (`asset-ai-analysis.tsx`), same honest-derived-score spirit, not a second model. */
export function deriveAiScore(changePercent: number, volume: number): number {
  const momentum = Math.max(-35, Math.min(35, changePercent * 4));
  const volumeBoost = volume > 10_000_000 ? 5 : 0;
  return Math.round(Math.max(0, Math.min(100, 50 + momentum + volumeBoost)));
}

/** Approximate — real USDTRY quotes are 402'd (Premium) on this app's FMP plan, confirmed against the live key. Used only as `getSimulatedQuote`'s fallback baseline, same as any other symbol. */
const FX_SIMULATED_BASELINE: Record<string, number> = {
  USDTRY: 34.5,
};

const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { quote: MarketQuote; expiresAt: number }>();

/**
 * Wavjor's symbols are bare tickers (AAPL, BTC, THYAO); FMP expects a
 * different string per asset class. No "forex" branch — this app doesn't
 * have a currency-pair asset category (see AssetCategory) — but the
 * per-category shape makes adding one later a one-line change. FX pairs
 * (e.g. "USDTRY") aren't in `ASSET_INDEX`, so they fall through to the
 * default case and pass through unchanged — already FMP's own convention.
 */
/** Exported so other server-only modules (e.g. `news-data.ts`'s symbol-specific news routing) reuse the SAME symbol normalization — never a one-off re-derivation (this is exactly where the existing crypto `${symbol}USD` normalization already lives). */
export function toFmpSymbol(symbol: string, category: AssetCategory): string {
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
  name?: string;
  price: number;
  changePercentage: number;
}[];

/**
 * The one place every FMP `fetch()` in this file (and, via the export
 * below, `lib/news-data.ts`) actually happens — timeout, revalidate,
 * `trackFmpCall()`, and status/parse-failure diagnostics are handled here
 * exactly once so every call site can't drift out of sync. Returns `null`
 * on ANY failure (missing-key callers should short-circuit before calling
 * this; a non-2xx status, a network/timeout error, or malformed JSON are
 * all indistinguishable to the caller — same fallback contract as before
 * this diagnostics pass, just now with the failure reason logged
 * server-side instead of silently discarded). Never throws.
 */
/**
 * Categories worth one bounded retry: genuinely transient (a timeout, a
 * dropped connection, a rate-limit under a concurrent burst — exactly what
 * a burst of ~15 simultaneous per-symbol crypto Tier 2 calls can trigger,
 * confirmed live: symbols that silently dropped from a scan cycle returned
 * valid quotes seconds later on an isolated single-symbol probe). `auth`/
 * `plan-restricted` are permanent for a given key/endpoint — retrying those
 * only burns quota on a call that will never succeed.
 */
const RETRYABLE_CATEGORIES = new Set<ProviderFailureCategory>([
  "timeout",
  "network",
  "rate-limit",
]);

const FETCH_RETRY_MAX_ATTEMPTS = 2;
const FETCH_RETRY_BASE_DELAY_MS = 150;
const FETCH_RETRY_JITTER_MS = 250;

function retryDelay(): Promise<void> {
  const delay = FETCH_RETRY_BASE_DELAY_MS + Math.random() * FETCH_RETRY_JITTER_MS;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Crypto Coverage Instrumentation — an optional, additive attempt-outcome
 * hook. Every existing caller omits it (default `undefined`, checked with
 * `?.()`), so this changes zero behavior for any pre-existing call site; it
 * exists so a caller that specifically needs real ATTEMPT/FIRST-PASS/RETRY/
 * FINAL success-rate numbers (currently only the crypto Tier 1/Tier 2 fetch
 * path) can observe each attempt's outcome without `fetchFmpJson` itself
 * knowing anything about crypto, cycles, or persistence.
 */
export type FetchAttemptOutcome = {
  attempt: number;
  succeeded: boolean;
  category: ProviderFailureCategory | null;
};

export async function fetchFmpJson<T>(
  url: string,
  options: {
    endpointFamily: string;
    symbol?: string;
    timeoutMs: number;
    onAttempt?: (outcome: FetchAttemptOutcome) => void;
  },
): Promise<T | null> {
  for (let attempt = 1; attempt <= FETCH_RETRY_MAX_ATTEMPTS; attempt++) {
    const isLastAttempt = attempt === FETCH_RETRY_MAX_ATTEMPTS;

    let response: Response;
    try {
      response = await fetch(url, {
        signal: AbortSignal.timeout(options.timeoutMs),
        next: { revalidate: FMP_REVALIDATE_SECONDS },
      });
    } catch (error) {
      const category = classifyProviderFetchError(error);
      if (!isLastAttempt && RETRYABLE_CATEGORIES.has(category)) {
        options.onAttempt?.({ attempt, succeeded: false, category });
        await retryDelay();
        continue;
      }
      options.onAttempt?.({ attempt, succeeded: false, category });
      logProviderFallback({
        provider: "fmp",
        endpointFamily: options.endpointFamily,
        category,
        symbol: options.symbol,
      });
      return null;
    }
    trackFmpCall();
    if (!response.ok) {
      const category = classifyProviderResponseStatus(response.status);
      if (!isLastAttempt && RETRYABLE_CATEGORIES.has(category)) {
        options.onAttempt?.({ attempt, succeeded: false, category });
        await retryDelay();
        continue;
      }
      options.onAttempt?.({ attempt, succeeded: false, category });
      logProviderFallback({
        provider: "fmp",
        endpointFamily: options.endpointFamily,
        category,
        status: response.status,
        symbol: options.symbol,
      });
      return null;
    }
    try {
      const parsed = (await response.json()) as T;
      options.onAttempt?.({ attempt, succeeded: true, category: null });
      return parsed;
    } catch {
      options.onAttempt?.({ attempt, succeeded: false, category: "malformed-response" });
      logProviderFallback({
        provider: "fmp",
        endpointFamily: options.endpointFamily,
        category: "malformed-response",
        symbol: options.symbol,
      });
      return null;
    }
  }
  return null;
}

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
      const category = resolveCategory(symbol);
      const fmpSymbol = toFmpSymbol(symbol, category);
      const url = `https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
      const data = await fetchFmpJson<FmpQuoteResponse>(url, {
        endpointFamily: "quote",
        symbol,
        timeoutMs: 5000,
      });
      if (!data) return null;

      const entry = Array.isArray(data) ? data[0] : null;
      if (!entry || typeof entry.price !== "number") {
        logProviderFallback({
          provider: "fmp",
          endpointFamily: "quote",
          category: "empty-response",
          symbol,
        });
        return null;
      }

      const changePercent = Number(entry.changePercentage) || 0;
      return {
        symbol,
        quote: {
          symbol,
          name: entry.name || symbol,
          price: entry.price,
          changePercent,
          currency: ASSET_INDEX.get(symbol)?.currency ?? currencyForCategory(category),
          sentiment: deriveSentiment(changePercent),
          isSimulated: false,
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

/** Stable within a request, drifts every 5 minutes of real time — the fallback used when FMP has no quote for a symbol (missing/invalid key, quota exhausted, network failure, or an unrecognized symbol) — also covers FX pairs via `FX_SIMULATED_BASELINE`. */
function getSimulatedQuote(symbol: string): MarketQuote | null {
  const asset = ASSET_INDEX.get(symbol);
  const basePrice = asset?.price ?? FX_SIMULATED_BASELINE[symbol];
  if (basePrice === undefined) return null;

  const JITTER_BUCKET_MS = 5 * 60_000;
  const JITTER_RANGE = 0.006;
  const bucket = Math.floor(Date.now() / JITTER_BUCKET_MS);
  let hash = bucket;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) | 0;
  }
  const normalized = (Math.sin(hash) + 1) / 2;
  const jitter = (normalized * 2 - 1) * JITTER_RANGE;
  const changePercent = (asset?.changePercent ?? 0) + jitter * 100;
  const category = resolveCategory(symbol);

  return {
    symbol,
    name: asset?.name ?? symbol,
    price: basePrice * (1 + jitter),
    changePercent,
    currency: asset?.currency ?? currencyForCategory(category),
    sentiment: deriveSentiment(changePercent),
    isSimulated: true,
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

/** Named wrapper over `getQuote` for FX pairs (e.g. "USDTRY") — same real-quote-then-simulated-fallback path and cache, just documented for what it's actually used for: converting a non-USD holding's value into USD for portfolio-wide totals. Returns units of `pair`'s quote currency per 1 base currency (e.g. "USDTRY" -> TRY per 1 USD). */
export async function getExchangeRate(pair: string): Promise<number | null> {
  const quote = await getQuote(pair);
  return quote?.price ?? null;
}

type FmpSearchResponse = {
  symbol: string;
  name: string;
  currency: string;
  exchange?: string;
}[];

function searchMockAssets(query: string): AssetSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return mockAssets
    .filter(
      (asset) => asset.symbol.toLowerCase().includes(q) || asset.name.toLowerCase().includes(q),
    )
    .slice(0, 10)
    .map((asset) => ({
      symbol: asset.symbol,
      name: asset.name,
      currency: asset.currency,
      category: asset.category,
    }));
}

/**
 * Exact-symbol or name-substring match against `KNOWN_CRYPTO_NAMES` — the
 * seed `searchSymbols` uses so a crypto major is actually findable (FMP's
 * search-symbol endpoint doesn't index crypto pairs, see that const's
 * comment). Returns at most one match; exact symbol equality wins over a
 * name substring hit.
 */
function matchKnownCrypto(query: string): AssetSearchResult | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  for (const [symbol, name] of Object.entries(KNOWN_CRYPTO_NAMES)) {
    if (symbol.toLowerCase() === q) {
      return { symbol, name, currency: "USD", category: "crypto" };
    }
  }
  for (const [symbol, name] of Object.entries(KNOWN_CRYPTO_NAMES)) {
    if (name.toLowerCase().includes(q)) {
      return { symbol, name, currency: "USD", category: "crypto" };
    }
  }
  return null;
}

/**
 * Live symbol search via FMP's `/stable/search-symbol` (the `/api/v3/search`
 * endpoint named in earlier specs is retired, same as the old quote
 * endpoint). Seeds a `matchKnownCrypto` hit first when the query matches a
 * crypto major — this also claims that symbol in the dedup set below, so a
 * FMP result for the same bare ticker (e.g. "SOL" resolving to the
 * unrelated stock "Emeren Group," confirmed live) never overrides it. Then
 * `mockAssets` matches (so the app's own known symbols — used for alerts,
 * watchlist, everywhere else — never disappear from search just because
 * FMP is unreachable), then live FMP results not already covered, deduped
 * by symbol. Filters out currencies this app doesn't support (only USD/TRY
 * are valid in `portfolio_holdings`) rather than letting an unsupported
 * currency reach the save step and fail there. Falls back to local-only
 * matches on any failure — never throws.
 */
export async function searchSymbols(query: string): Promise<AssetSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cryptoMatch = matchKnownCrypto(trimmed);
  const localMatches = searchMockAssets(trimmed);
  const seeded =
    cryptoMatch && !localMatches.some((match) => match.symbol === cryptoMatch.symbol)
      ? [cryptoMatch, ...localMatches]
      : localMatches;

  if (!serverEnv.VITE_FMP_API_KEY) {
    return seeded;
  }

  const url = `https://financialmodelingprep.com/stable/search-symbol?query=${encodeURIComponent(trimmed)}&limit=10&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const data = await fetchFmpJson<FmpSearchResponse>(url, {
    endpointFamily: "search",
    timeoutMs: 5000,
  });
  if (!data) return seeded;
  if (!Array.isArray(data)) {
    logProviderFallback({ provider: "fmp", endpointFamily: "search", category: "empty-response" });
    return seeded;
  }

  const seen = new Set(seeded.map((match) => match.symbol));
  const merged = [...seeded];
  for (const entry of data) {
    if (entry.currency !== "USD" && entry.currency !== "TRY") continue;
    if (seen.has(entry.symbol)) continue;
    seen.add(entry.symbol);
    merged.push({
      symbol: entry.symbol,
      name: entry.name,
      currency: entry.currency,
      category: entry.exchange === "CRYPTO" ? "crypto" : "us-stock",
    });
  }
  return merged.slice(0, 10);
}

export type LiveAssetSummary = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  marketCap: number;
  volume: number;
  currency: "USD" | "TRY";
  category: AssetCategory;
  sentiment: MarketSentiment;
  /** Derived from real change%/volume (see `deriveAiScore`) — not a real AI model, an honest deterministic score, same spirit as the rest of this app's "no engine exists yet" derived numbers. */
  aiSentimentScore: number;
};

type CuratedSymbol = {
  symbol: string;
  name: string;
  currency: "USD" | "TRY";
  category: AssetCategory;
};

/**
 * `most-actives` (used for "all"/"us-stock") is a US-market endpoint —
 * there's no FMP "most active BIST stocks" equivalent on this plan, and
 * batch/ETF/commodity-fund/BIST quotes are broadly 402'd here regardless
 * (confirmed per-symbol against the live key: every ETF tested except SPY,
 * every commodity fund except GLD, every BIST ticker). So non-US categories
 * use a small curated symbol list instead of a live "most active" feed —
 * still real quotes where FMP allows it (crypto majors all succeeded),
 * falling back to `POPULAR_SIMULATED_BASELINE` where it doesn't.
 */
const CURATED_POPULAR: Partial<Record<AssetCategory, CuratedSymbol[]>> = {
  // Radar Crypto Coverage Expansion — grown from 7 to 12, every addition
  // live-verified against the real key before being added here (`MATIC`/
  // `DOT`/`AVAX`/`LINK`/`LTC` — confirmed real, non-402 quotes on this FMP
  // plan, same discipline as the original 7's own "crypto majors all
  // succeeded" verification). This is Radar's TIER 1 ("always monitored") —
  // see `crypto-discovery.ts` for TIER 2 (a larger, rotating, still
  // real-verified universe) and `shared-watch-universe.ts` for TIER 3
  // (every user's own tracked crypto, unconditionally included).
  crypto: [
    { symbol: "BTC", name: "Bitcoin", currency: "USD", category: "crypto" },
    { symbol: "ETH", name: "Ethereum", currency: "USD", category: "crypto" },
    { symbol: "SOL", name: "Solana", currency: "USD", category: "crypto" },
    { symbol: "XRP", name: "XRP", currency: "USD", category: "crypto" },
    { symbol: "BNB", name: "BNB", currency: "USD", category: "crypto" },
    { symbol: "ADA", name: "Cardano", currency: "USD", category: "crypto" },
    { symbol: "DOGE", name: "Dogecoin", currency: "USD", category: "crypto" },
    { symbol: "MATIC", name: "Polygon", currency: "USD", category: "crypto" },
    { symbol: "DOT", name: "Polkadot", currency: "USD", category: "crypto" },
    { symbol: "AVAX", name: "Avalanche", currency: "USD", category: "crypto" },
    { symbol: "LINK", name: "Chainlink", currency: "USD", category: "crypto" },
    { symbol: "LTC", name: "Litecoin", currency: "USD", category: "crypto" },
  ],
  bist: [
    { symbol: "THYAO", name: "Türk Hava Yolları A.O.", currency: "TRY", category: "bist" },
    { symbol: "GARAN", name: "Garanti BBVA", currency: "TRY", category: "bist" },
    { symbol: "AKBNK", name: "Akbank T.A.Ş.", currency: "TRY", category: "bist" },
    { symbol: "ASELS", name: "Aselsan A.Ş.", currency: "TRY", category: "bist" },
    { symbol: "BIMAS", name: "BİM Birleşik Mağazalar", currency: "TRY", category: "bist" },
    { symbol: "EREGL", name: "Ereğli Demir ve Çelik", currency: "TRY", category: "bist" },
    { symbol: "KCHOL", name: "Koç Holding A.Ş.", currency: "TRY", category: "bist" },
    { symbol: "SISE", name: "Türkiye Şişe ve Cam", currency: "TRY", category: "bist" },
    { symbol: "TUPRS", name: "Tüpraş", currency: "TRY", category: "bist" },
    { symbol: "YKBNK", name: "Yapı Kredi Bankası", currency: "TRY", category: "bist" },
  ],
  etf: [
    { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", currency: "USD", category: "etf" },
    { symbol: "QQQ", name: "Invesco QQQ Trust", currency: "USD", category: "etf" },
    { symbol: "VOO", name: "Vanguard S&P 500 ETF", currency: "USD", category: "etf" },
    { symbol: "IWM", name: "iShares Russell 2000 ETF", currency: "USD", category: "etf" },
    { symbol: "DIA", name: "SPDR Dow Jones Industrial ETF", currency: "USD", category: "etf" },
  ],
  commodity: [
    { symbol: "GLD", name: "SPDR Gold Shares", currency: "USD", category: "commodity" },
    { symbol: "SLV", name: "iShares Silver Trust", currency: "USD", category: "commodity" },
    { symbol: "USO", name: "United States Oil Fund", currency: "USD", category: "commodity" },
  ],
};

/**
 * Phase 5 audit fix — every symbol this app already knows to be an ETF,
 * from the two curated/mock catalogs this file already ships (never a new
 * fetch, never a new data source). Exists because `PortfolioHolding.assetType`
 * (`PortfolioAssetType` — `"equity" | "crypto" | "commodity" | "cash"`) has
 * no distinct ETF value at all: `add-position-modal.tsx`'s own
 * `CATEGORY_TO_ASSET_TYPE` maps `AssetCategory: "etf"` to `assetType: "equity"`,
 * so an ETF holding is otherwise indistinguishable from a real operating
 * company's stock at the `PortfolioHolding` level. Callers that need to
 * exclude ETFs from company-fundamentals-only logic (sector/industry/peer
 * classification, which genuinely doesn't apply to a fund) can check this
 * set instead of `assetType`.
 */
export const KNOWN_ETF_SYMBOLS: ReadonlySet<string> = new Set([
  ...(CURATED_POPULAR.etf ?? []).map((entry) => entry.symbol),
  ...mockAssets.filter((asset) => asset.category === "etf").map((asset) => asset.symbol),
]);

export function isKnownEtfSymbol(symbol: string): boolean {
  return KNOWN_ETF_SYMBOLS.has(symbol.trim().toUpperCase());
}

/** Approximate — fallback for curated symbols that 402 on this FMP plan (see `CURATED_POPULAR`'s comment). Same graceful-fallback tier as `FX_SIMULATED_BASELINE`; `THYAO`/`BTC`/`ETH`/`SPY`/`GLD` don't need an entry here since they already have one in `mockAssets`/`ASSET_INDEX`. */
const POPULAR_SIMULATED_BASELINE: Record<string, { price: number; changePercent: number }> = {
  GARAN: { price: 118.5, changePercent: 0.8 },
  AKBNK: { price: 62.3, changePercent: -0.4 },
  ASELS: { price: 84.7, changePercent: 1.6 },
  BIMAS: { price: 545, changePercent: 0.3 },
  EREGL: { price: 41.2, changePercent: -0.9 },
  KCHOL: { price: 189, changePercent: 0.5 },
  SISE: { price: 47.8, changePercent: -0.2 },
  TUPRS: { price: 152, changePercent: 1.1 },
  YKBNK: { price: 33.6, changePercent: 0.7 },
  QQQ: { price: 520, changePercent: 0.4 },
  VOO: { price: 545, changePercent: 0.3 },
  IWM: { price: 228, changePercent: -0.5 },
  DIA: { price: 428, changePercent: 0.2 },
  SLV: { price: 27.4, changePercent: 0.6 },
  USO: { price: 74.1, changePercent: -1.2 },
};

type FmpFullQuote = {
  symbol: string;
  name: string;
  price: number;
  changePercentage: number;
  marketCap?: number;
  volume?: number;
};

async function fetchFullQuote(
  fmpSymbol: string,
  onAttempt?: (outcome: FetchAttemptOutcome) => void,
): Promise<{
  name: string;
  price: number;
  changePercent: number;
  marketCap: number;
  volume: number;
} | null> {
  if (!serverEnv.VITE_FMP_API_KEY) return null;
  const url = `https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const data = await fetchFmpJson<FmpFullQuote[]>(url, {
    endpointFamily: "quote",
    symbol: fmpSymbol,
    timeoutMs: 5000,
    onAttempt,
  });
  if (!data) return null;

  const entry = Array.isArray(data) ? data[0] : null;
  if (!entry || typeof entry.price !== "number") {
    logProviderFallback({
      provider: "fmp",
      endpointFamily: "quote",
      category: "empty-response",
      symbol: fmpSymbol,
    });
    return null;
  }

  return {
    name: entry.name ?? fmpSymbol,
    price: entry.price,
    changePercent: Number(entry.changePercentage) || 0,
    marketCap: Number(entry.marketCap) || 0,
    volume: Number(entry.volume) || 0,
  };
}

async function getMostActiveAssets(): Promise<LiveAssetSummary[]> {
  if (!serverEnv.VITE_FMP_API_KEY) return [];

  const url = `https://financialmodelingprep.com/stable/most-actives?apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const data = await fetchFmpJson<
    { symbol: string; name: string; price: number; changesPercentage: number }[]
  >(url, { endpointFamily: "most-actives", timeoutMs: 8000 });
  if (!data) return [];
  if (!Array.isArray(data)) {
    logProviderFallback({
      provider: "fmp",
      endpointFamily: "most-actives",
      category: "empty-response",
    });
    return [];
  }

  const candidates = data.slice(0, 15);

  // most-actives already carries symbol/name/price/change — enough to
  // render a row on its own. marketCap/volume aren't in that response, so
  // a best-effort per-symbol quote enriches them where possible; most of
  // these tickers 402 on a follow-up /quote call on this plan (confirmed
  // live — even most-actives' own obscure/penny-stock names fall outside
  // the allowed quote set here), so a failed enrichment just means
  // marketCap/volume stay 0 for that row, not that the row disappears.
  const settled = await Promise.allSettled(
    candidates.map((candidate) => fetchFullQuote(candidate.symbol)),
  );

  return candidates.map((candidate, index): LiveAssetSummary => {
    const outcome = settled[index];
    const full = outcome.status === "fulfilled" ? outcome.value : null;
    const changePercent = full?.changePercent ?? (Number(candidate.changesPercentage) || 0);

    return {
      symbol: candidate.symbol,
      name: full?.name || candidate.name,
      price: full?.price ?? candidate.price,
      changePercent,
      marketCap: full?.marketCap ?? 0,
      volume: full?.volume ?? 0,
      currency: "USD",
      category: "us-stock",
      sentiment: deriveSentiment(changePercent),
      aiSentimentScore: deriveAiScore(changePercent, full?.volume ?? 0),
    };
  });
}

async function getCuratedCategoryAssets(category: AssetCategory): Promise<LiveAssetSummary[]> {
  const curated = CURATED_POPULAR[category];
  if (!curated) return [];

  const results = await Promise.all(
    curated.map(async (item): Promise<LiveAssetSummary | null> => {
      const fmpSymbol = toFmpSymbol(item.symbol, item.category);
      const full = await fetchFullQuote(fmpSymbol);
      if (full) {
        return {
          symbol: item.symbol,
          name: full.name && full.name !== fmpSymbol ? full.name : item.name,
          price: full.price,
          changePercent: full.changePercent,
          marketCap: full.marketCap,
          volume: full.volume,
          currency: item.currency,
          category: item.category,
          sentiment: deriveSentiment(full.changePercent),
          aiSentimentScore: deriveAiScore(full.changePercent, full.volume),
        };
      }

      const asset = ASSET_INDEX.get(item.symbol);
      const baseline = POPULAR_SIMULATED_BASELINE[item.symbol] ?? asset;
      if (!baseline) return null;

      return {
        symbol: item.symbol,
        name: item.name,
        price: baseline.price,
        changePercent: baseline.changePercent,
        marketCap: 0,
        volume: 0,
        currency: item.currency,
        category: item.category,
        sentiment: deriveSentiment(baseline.changePercent),
        aiSentimentScore: deriveAiScore(baseline.changePercent, 0),
      };
    }),
  );

  return results.filter((result): result is LiveAssetSummary => result !== null);
}

/**
 * Radar Crypto Coverage Expansion — TIER 2 (rotating discovery). A larger,
 * still hand-verified (never a blind scan of FMP's full ~4,785-symbol
 * `/stable/cryptocurrency-list` directory — spot-checked live and most of
 * that list is single-digit-dollar-market-cap noise, e.g. a real response
 * with `volume: 2` seen during audit) pool of well-known crypto assets
 * beyond TIER 1's always-monitored 12. `crypto-discovery.ts` rotates a
 * bounded subset of `CRYPTO_TIER2_SYMBOLS` through this per scan cycle —
 * this function is the plain "fetch a real quote for exactly these
 * symbols" primitive, the same one-request-per-symbol pattern
 * `getCuratedCategoryAssets` already uses (FMP's stable API has no working
 * batch-quote endpoint on this plan — confirmed, see `fetchFmpQuotes`'s own
 * comment). Fail-closed: unlike `getCuratedCategoryAssets`, this never
 * falls back to a simulated baseline (none of these symbols have one) — a
 * failed/missing quote just drops that symbol from this cycle's results,
 * never fabricates one.
 */
/**
 * Live production evidence (Radar crypto rotation verification): firing the
 * full Tier 2 rotation window (up to 15 symbols) as one simultaneous
 * `Promise.all` burst left roughly 40% of symbols failing consistently
 * across cycles — the SAME symbols, still individually valid when probed in
 * isolation seconds later — even after `fetchFmpJson`'s own bounded retry
 * (a short jittered delay wasn't enough to clear whatever burst-concurrency
 * limit FMP enforces). Chunking the burst itself, not just retrying after
 * the fact, addresses the cause directly: never more than
 * `CRYPTO_QUOTE_CHUNK_SIZE` requests in flight to FMP from this call at
 * once, with a short pause between chunks.
 */
const CRYPTO_QUOTE_CHUNK_SIZE = 5;
const CRYPTO_QUOTE_CHUNK_DELAY_MS = 350;

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/**
 * Crypto Coverage Instrumentation — real per-cycle ATTEMPT/FIRST-PASS/RETRY/
 * FINAL numbers for the Tier 1/Tier 2 crypto fetch path, the exact
 * observability gap `admin/radar-diagnostics.ts` previously left `null`
 * ("only console-logs outcomes today, nothing persists a per-cycle retry-
 * success counter yet — a real answer needs a schema addition, not a
 * fabricated number"). No schema addition needed after all: this is
 * additive, in-memory, per-call data the caller (`universe.ts`'s crypto
 * discovery, wired into `background-orchestration/service.ts`) threads into
 * the existing `orchestration_runs.payload` jsonb.
 */
export type CryptoFetchCycleMetrics = {
  attempted: number;
  firstPassSuccess: number;
  retryRecovered: number;
  finalFailure: number;
  failuresByCategory: Partial<Record<ProviderFailureCategory, number>>;
};

export function createCryptoFetchCycleMetrics(): CryptoFetchCycleMetrics {
  return { attempted: 0, firstPassSuccess: 0, retryRecovered: 0, finalFailure: 0, failuresByCategory: {} };
}

export async function getCryptoQuotesForSymbols(
  symbols: { symbol: string; name: string }[],
  metrics?: CryptoFetchCycleMetrics,
): Promise<LiveAssetSummary[]> {
  const results: (LiveAssetSummary | null)[] = [];
  const chunks = chunk(symbols, CRYPTO_QUOTE_CHUNK_SIZE);

  for (let i = 0; i < chunks.length; i++) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, CRYPTO_QUOTE_CHUNK_DELAY_MS));
    const chunkResults = await Promise.all(
      chunks[i].map(async (item): Promise<LiveAssetSummary | null> => {
        if (metrics) metrics.attempted += 1;
        const outcomes: FetchAttemptOutcome[] = [];
        const fmpSymbol = toFmpSymbol(item.symbol, "crypto");
        const full = await fetchFullQuote(fmpSymbol, metrics ? (o) => outcomes.push(o) : undefined);
        if (metrics) {
          const lastSucceeded = outcomes.at(-1)?.succeeded === true;
          if (lastSucceeded) {
            if (outcomes.length === 1) metrics.firstPassSuccess += 1;
            else metrics.retryRecovered += 1;
          } else {
            metrics.finalFailure += 1;
            const lastCategory = outcomes.at(-1)?.category;
            if (lastCategory) {
              metrics.failuresByCategory[lastCategory] = (metrics.failuresByCategory[lastCategory] ?? 0) + 1;
            }
          }
        }
        if (!full) return null;
        return {
          symbol: item.symbol,
          name: full.name && full.name !== fmpSymbol ? full.name : item.name,
          price: full.price,
          changePercent: full.changePercent,
          marketCap: full.marketCap,
          volume: full.volume,
          currency: "USD",
          category: "crypto",
          sentiment: deriveSentiment(full.changePercent),
          aiSentimentScore: deriveAiScore(full.changePercent, full.volume),
        };
      }),
    );
    results.push(...chunkResults);
  }

  return results.filter((result): result is LiveAssetSummary => result !== null);
}

/**
 * Enriches one `searchSymbols()` match with a real quote (price/change/
 * marketCap/volume) for `searchLiveAssets`. Same optional-enrichment
 * fallback tier as `getCuratedCategoryAssets`: a real quote wins, a
 * simulated baseline is the fallback, and only a match with neither drops
 * out (returns null) — never a fabricated $0 row.
 */
async function enrichSearchMatch(match: AssetSearchResult): Promise<LiveAssetSummary | null> {
  const fmpSymbol = toFmpSymbol(match.symbol, match.category);
  const full = await fetchFullQuote(fmpSymbol);
  if (full) {
    return {
      symbol: match.symbol,
      name: full.name && full.name !== fmpSymbol ? full.name : match.name,
      price: full.price,
      changePercent: full.changePercent,
      marketCap: full.marketCap,
      volume: full.volume,
      currency: match.currency,
      category: match.category,
      sentiment: deriveSentiment(full.changePercent),
      aiSentimentScore: deriveAiScore(full.changePercent, full.volume),
    };
  }

  const asset = ASSET_INDEX.get(match.symbol);
  const baseline = POPULAR_SIMULATED_BASELINE[match.symbol] ?? asset;
  if (!baseline) return null;

  return {
    symbol: match.symbol,
    name: match.name,
    price: baseline.price,
    changePercent: baseline.changePercent,
    marketCap: 0,
    volume: 0,
    currency: match.currency,
    category: match.category,
    sentiment: deriveSentiment(baseline.changePercent),
    aiSentimentScore: deriveAiScore(baseline.changePercent, 0),
  };
}

const SEARCH_CACHE_TTL_MS = 45_000;
const searchCache = new Map<string, { data: LiveAssetSummary[]; expiresAt: number }>();

/**
 * Powers the Asset Explorer's search bar directly against FMP, instead of
 * client-side filtering over whatever category the table already has
 * loaded — so typing "SOL" finds Solana even while the "BIST" category
 * pill is selected. `searchSymbols()` resolves the query to up to 10
 * candidate symbols (mockAssets + live FMP `/stable/search-symbol`, the
 * same merge the Add Position combobox and ⌘K use), then each candidate is
 * enriched with a real quote via `enrichSearchMatch`. Cached briefly per
 * query text so retyping/backspacing over the same debounced value within
 * the window doesn't re-hit FMP.
 */
export async function searchLiveAssets(query: string): Promise<LiveAssetSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const matches = await searchSymbols(trimmed);
  const enriched = await Promise.all(matches.map(enrichSearchMatch));
  const results = enriched.filter((result): result is LiveAssetSummary => result !== null);

  searchCache.set(cacheKey, { data: results, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
  return results;
}

const POPULAR_CACHE_TTL_MS = 300_000;
const popularCache = new Map<string, { data: LiveAssetSummary[]; expiresAt: number }>();

/**
 * Powers the Asset Explorer (`/assets`) — real FMP data with a 300s
 * in-memory cache per category (separate from the 60s per-symbol quote
 * cache above, matching the coarser refresh rate a "popular assets" list
 * needs vs. a live price). "all"/"us-stock" use `/stable/most-actives`
 * (confirmed working); every other category uses a small curated list with
 * graceful per-symbol fallback — see `CURATED_POPULAR`'s comment for why.
 */
export async function getPopularAssets(
  category: AssetCategory | "all" = "all",
): Promise<LiveAssetSummary[]> {
  const cached = popularCache.get(category);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const results =
    category === "all" || category === "us-stock"
      ? await getMostActiveAssets()
      : await getCuratedCategoryAssets(category);

  popularCache.set(category, { data: results, expiresAt: Date.now() + POPULAR_CACHE_TTL_MS });
  return results;
}

type IndexDefinition = { symbol: string; name: string; fmpSymbol: string; currency: "USD" | "TRY" };

/**
 * Major indices for the Dashboard's Market Overview — a distinct concept
 * from AssetCategory (this app has no "index" category anywhere else), so
 * these live here rather than in CURATED_POPULAR. Real quotes via the same
 * `fetchFullQuote()` used elsewhere in this file — index quotes haven't
 * been confirmed to 402 on this plan the way BIST equities/most ETFs/most
 * commodities/news do, so a real attempt is made first per symbol, same
 * graceful-fallback shape as everything else in this file.
 */
const MAJOR_INDICES: IndexDefinition[] = [
  { symbol: "SPX", name: "S&P 500", fmpSymbol: "^GSPC", currency: "USD" },
  { symbol: "NDX", name: "Nasdaq 100", fmpSymbol: "^NDX", currency: "USD" },
  { symbol: "DJI", name: "Dow Jones", fmpSymbol: "^DJI", currency: "USD" },
  { symbol: "XU100", name: "BIST 100", fmpSymbol: "XU100.IS", currency: "TRY" },
];

/** Fallback baseline if FMP has no quote for an index — same tier as `FX_SIMULATED_BASELINE`/`POPULAR_SIMULATED_BASELINE`, clearly separated in code from the real-quote path above and never surfaced as "mock" in the UI. */
const INDEX_SIMULATED_BASELINE: Record<string, { price: number; changePercent: number }> = {
  SPX: { price: 5921.34, changePercent: 0.42 },
  NDX: { price: 20734.11, changePercent: 0.68 },
  DJI: { price: 42150.8, changePercent: 0.25 },
  XU100: { price: 9842.15, changePercent: 1.24 },
};

const INDICES_CACHE_TTL_MS = 300_000;
let indicesCache: { data: MarketQuote[]; expiresAt: number } | null = null;

/**
 * Powers the Dashboard's Market Overview. 300s cache (matches the "popular
 * list" refresh rate, coarser than a live per-symbol quote) since indices
 * are at-a-glance market context, not a precisely-timed price.
 */
export async function getMarketIndices(): Promise<MarketQuote[]> {
  const now = Date.now();
  if (indicesCache && indicesCache.expiresAt > now) {
    return indicesCache.data;
  }

  const results = await Promise.all(
    MAJOR_INDICES.map(async (index): Promise<MarketQuote | null> => {
      const full = await fetchFullQuote(index.fmpSymbol);
      if (full) {
        return {
          symbol: index.symbol,
          name: index.name,
          price: full.price,
          changePercent: full.changePercent,
          currency: index.currency,
          sentiment: deriveSentiment(full.changePercent),
          isSimulated: false,
        };
      }

      const baseline = INDEX_SIMULATED_BASELINE[index.symbol];
      if (!baseline) return null;
      return {
        symbol: index.symbol,
        name: index.name,
        price: baseline.price,
        changePercent: baseline.changePercent,
        currency: index.currency,
        sentiment: deriveSentiment(baseline.changePercent),
        isSimulated: true,
      };
    }),
  );

  const data = results.filter((result): result is MarketQuote => result !== null);
  indicesCache = { data, expiresAt: now + INDICES_CACHE_TTL_MS };
  return data;
}

export type AssetChartPoint = { date: string; price: number };

export type AssetFinancials = {
  revenue: number | null;
  grossProfit: number | null;
  operatingIncome: number | null;
  netIncome: number | null;
  ebitda: number | null;
  freeCashFlow: number | null;
};

export type AssetDetailSummary = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
  marketCap: number;
  volume: number | null;
  currency: "USD" | "TRY";
  category: AssetCategory;
  sentiment: MarketSentiment;
  yearLow: number | null;
  yearHigh: number | null;
  /** Company profile fields — only present when the profile endpoint resolved (see `getAssetCore`); crypto/quote-fallback assets leave these null rather than fabricated. */
  description: string | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  exchange: string | null;
  website: string | null;
  employees: number | null;
  /** All below are optional enrichment (ratios-ttm / financial-growth) — null when unavailable (e.g. crypto, or a 402'd symbol on this plan), never fabricated. */
  peRatio: number | null;
  eps: number | null;
  profitMargin: number | null;
  revenueGrowth: number | null;
  pbRatio: number | null;
  roe: number | null;
  roa: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  /** Raw income-statement/cash-flow figures (`getAssetFinancials`) — a stock-only concept, null on crypto or a 402'd symbol, never a fabricated dollar figure. */
  financials: AssetFinancials | null;
  chart: AssetChartPoint[];
};

type FmpProfileEntry = {
  symbol: string;
  companyName: string;
  price: number;
  changePercentage: number;
  marketCap: number;
  currency: string;
  range: string;
  volume?: number;
  description?: string;
  sector?: string;
  industry?: string;
  country?: string;
  exchange?: string;
  website?: string;
  fullTimeEmployees?: string | number;
};

type FmpDetailQuoteEntry = {
  symbol: string;
  name: string;
  price: number;
  changePercentage: number;
  marketCap?: number;
  yearLow?: number;
  yearHigh?: number;
  volume?: number;
};

type AssetCore = {
  name: string;
  price: number;
  changePercent: number;
  marketCap: number;
  currency: "USD" | "TRY";
  yearLow: number | null;
  yearHigh: number | null;
  volume: number | null;
  description: string | null;
  sector: string | null;
  industry: string | null;
  country: string | null;
  exchange: string | null;
  website: string | null;
  employees: number | null;
};

const EMPTY_PROFILE_FIELDS = {
  volume: null,
  description: null,
  sector: null,
  industry: null,
  country: null,
  exchange: null,
  website: null,
  employees: null,
} as const;

/**
 * Profile has richer fields (52-week range, currency) but doesn't cover
 * crypto (confirmed live: `/stable/profile?symbol=SOLUSD` returns `[]`,
 * 200 status, not an error) — quote does. Tries profile first, falls back
 * to quote, so every category this app supports (stock/BIST/crypto)
 * resolves through one of the two. Returns null only when both fail —
 * that's the signal `getAssetDetail` uses to treat the symbol as
 * not-found.
 */
async function getAssetCore(fmpSymbol: string, category: AssetCategory): Promise<AssetCore | null> {
  if (!serverEnv.VITE_FMP_API_KEY) return null;

  const profileUrl = `https://financialmodelingprep.com/stable/profile?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const profileData = await fetchFmpJson<FmpProfileEntry[]>(profileUrl, {
    endpointFamily: "profile",
    symbol: fmpSymbol,
    timeoutMs: 5000,
  });
  if (profileData) {
    const entry = Array.isArray(profileData) ? profileData[0] : null;
    // No entry (e.g. crypto — confirmed live: profile returns `[]`, 200
    // status, not an error) is an EXPECTED fallthrough to the quote
    // endpoint below, not a failure worth logging on its own — the
    // fetchFmpJson call above already logged any genuine status/network/
    // parse failure.
    if (entry && typeof entry.price === "number") {
      const [low, high] = entry.range?.split("-").map(Number) ?? [];
      const employees =
        typeof entry.fullTimeEmployees === "string"
          ? Number(entry.fullTimeEmployees)
          : (entry.fullTimeEmployees ?? null);
      return {
        name: entry.companyName || fmpSymbol,
        price: entry.price,
        changePercent: Number(entry.changePercentage) || 0,
        marketCap: Number(entry.marketCap) || 0,
        currency: entry.currency === "TRY" ? "TRY" : "USD",
        yearLow: Number.isFinite(low) ? low : null,
        yearHigh: Number.isFinite(high) ? high : null,
        volume: typeof entry.volume === "number" ? entry.volume : null,
        description: entry.description || null,
        sector: entry.sector || null,
        industry: entry.industry || null,
        country: entry.country || null,
        exchange: entry.exchange || null,
        website: entry.website || null,
        employees: typeof employees === "number" && Number.isFinite(employees) ? employees : null,
      };
    }
  }

  const quoteUrl = `https://financialmodelingprep.com/stable/quote?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const quoteData = await fetchFmpJson<FmpDetailQuoteEntry[]>(quoteUrl, {
    endpointFamily: "quote",
    symbol: fmpSymbol,
    timeoutMs: 5000,
  });
  if (!quoteData) return null;
  const entry = Array.isArray(quoteData) ? quoteData[0] : null;
  if (!entry || typeof entry.price !== "number") {
    logProviderFallback({
      provider: "fmp",
      endpointFamily: "quote",
      category: "empty-response",
      symbol: fmpSymbol,
    });
    return null;
  }

  return {
    name: entry.name || fmpSymbol,
    price: entry.price,
    changePercent: Number(entry.changePercentage) || 0,
    marketCap: Number(entry.marketCap) || 0,
    currency: currencyForCategory(category),
    yearLow: typeof entry.yearLow === "number" ? entry.yearLow : null,
    yearHigh: typeof entry.yearHigh === "number" ? entry.yearHigh : null,
    ...EMPTY_PROFILE_FIELDS,
    volume: typeof entry.volume === "number" ? entry.volume : null,
  };
}

type AssetRatios = {
  peRatio: number | null;
  eps: number | null;
  profitMargin: number | null;
  revenueGrowth: number | null;
  pbRatio: number | null;
  roe: number | null;
  roa: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
};

const EMPTY_RATIOS: AssetRatios = {
  peRatio: null,
  eps: null,
  profitMargin: null,
  revenueGrowth: null,
  pbRatio: null,
  roe: null,
  roa: null,
  debtToEquity: null,
  currentRatio: null,
  grossMargin: null,
  operatingMargin: null,
};

/**
 * Optional enrichment (TTM ratios + latest FY revenue growth) — a
 * stock-only concept, so crypto/invalid symbols naturally resolve to all
 * nulls here, not an error. Never gates `getAssetDetail`; a failure just
 * leaves these stats as "—" in the UI. All fields below come from the
 * *same* single `/stable/ratios-ttm` response already fetched for
 * peRatio/eps/profitMargin — reading more fields off it is free, no extra
 * FMP call.
 */
async function getAssetRatios(fmpSymbol: string): Promise<AssetRatios> {
  if (!serverEnv.VITE_FMP_API_KEY) return EMPTY_RATIOS;

  const [ratiosResult, growthResult] = await Promise.allSettled([
    fetchFmpJson<Record<string, unknown>>(
      `https://financialmodelingprep.com/stable/ratios-ttm?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`,
      { endpointFamily: "ratios", symbol: fmpSymbol, timeoutMs: 5000 },
    ),
    fetchFmpJson<Record<string, unknown>[]>(
      `https://financialmodelingprep.com/stable/financial-growth?symbol=${encodeURIComponent(fmpSymbol)}&limit=1&apikey=${serverEnv.VITE_FMP_API_KEY}`,
      { endpointFamily: "growth", symbol: fmpSymbol, timeoutMs: 5000 },
    ),
  ]);

  const ratios =
    ratiosResult.status === "fulfilled" && ratiosResult.value && !Array.isArray(ratiosResult.value)
      ? (ratiosResult.value as Record<string, unknown>)
      : null;
  const growthData = growthResult.status === "fulfilled" ? growthResult.value : null;
  const growthEntry = Array.isArray(growthData) ? (growthData[0] as Record<string, unknown>) : null;

  const peRatio = ratios?.priceToEarningsRatioTTM;
  const eps = ratios?.netIncomePerShareTTM;
  const profitMargin = ratios?.netProfitMarginTTM;
  const revenueGrowth = growthEntry?.revenueGrowth;
  const pbRatio = ratios?.priceToBookRatioTTM;
  const roe = ratios?.returnOnEquityTTM;
  const roa = ratios?.returnOnAssetsTTM;
  const debtToEquity = ratios?.debtToEquityRatioTTM;
  const currentRatio = ratios?.currentRatioTTM;
  const grossMargin = ratios?.grossProfitMarginTTM;
  const operatingMargin = ratios?.operatingProfitMarginTTM;

  const num = (value: unknown): number | null => (typeof value === "number" ? value : null);

  return {
    peRatio: num(peRatio),
    eps: num(eps),
    profitMargin: num(profitMargin),
    revenueGrowth: num(revenueGrowth),
    pbRatio: num(pbRatio),
    roe: num(roe),
    roa: num(roa),
    debtToEquity: num(debtToEquity),
    currentRatio: num(currentRatio),
    grossMargin: num(grossMargin),
    operatingMargin: num(operatingMargin),
  };
}

type AssetFinancialsResponse = {
  revenue?: number;
  grossProfit?: number;
  operatingIncome?: number;
  netIncome?: number;
  ebitda?: number;
};

type AssetCashFlowResponse = {
  freeCashFlow?: number;
};

const EMPTY_FINANCIALS: AssetFinancials = {
  revenue: null,
  grossProfit: null,
  operatingIncome: null,
  netIncome: null,
  ebitda: null,
  freeCashFlow: null,
};

/**
 * Optional enrichment — raw income-statement + cash-flow figures, a
 * stock-only concept like `getAssetRatios` above (same graceful-null
 * fallback, never gates `getAssetDetail`). Two endpoints, fetched in
 * parallel and independently null-safe, since a plan that allows
 * `ratios-ttm` doesn't necessarily allow these too — untested territory
 * on this app's FMP plan, unlike the confirmed-working ratios/growth
 * calls, so a failure here should never break the rest of the page.
 */
async function getAssetFinancials(fmpSymbol: string): Promise<AssetFinancials> {
  if (!serverEnv.VITE_FMP_API_KEY) return EMPTY_FINANCIALS;

  const [incomeResult, cashFlowResult] = await Promise.allSettled([
    fetchFmpJson<AssetFinancialsResponse[]>(
      `https://financialmodelingprep.com/stable/income-statement?symbol=${encodeURIComponent(fmpSymbol)}&limit=1&apikey=${serverEnv.VITE_FMP_API_KEY}`,
      { endpointFamily: "income-statement", symbol: fmpSymbol, timeoutMs: 5000 },
    ),
    fetchFmpJson<AssetCashFlowResponse[]>(
      `https://financialmodelingprep.com/stable/cash-flow-statement?symbol=${encodeURIComponent(fmpSymbol)}&limit=1&apikey=${serverEnv.VITE_FMP_API_KEY}`,
      { endpointFamily: "cash-flow", symbol: fmpSymbol, timeoutMs: 5000 },
    ),
  ]);

  const incomeData = incomeResult.status === "fulfilled" ? incomeResult.value : null;
  const incomeEntry = Array.isArray(incomeData) ? (incomeData[0] as AssetFinancialsResponse) : null;
  const cashFlowData = cashFlowResult.status === "fulfilled" ? cashFlowResult.value : null;
  const cashFlowEntry = Array.isArray(cashFlowData)
    ? (cashFlowData[0] as AssetCashFlowResponse)
    : null;

  return {
    revenue: typeof incomeEntry?.revenue === "number" ? incomeEntry.revenue : null,
    grossProfit: typeof incomeEntry?.grossProfit === "number" ? incomeEntry.grossProfit : null,
    operatingIncome:
      typeof incomeEntry?.operatingIncome === "number" ? incomeEntry.operatingIncome : null,
    netIncome: typeof incomeEntry?.netIncome === "number" ? incomeEntry.netIncome : null,
    ebitda: typeof incomeEntry?.ebitda === "number" ? incomeEntry.ebitda : null,
    freeCashFlow:
      typeof cashFlowEntry?.freeCashFlow === "number" ? cashFlowEntry.freeCashFlow : null,
  };
}

/**
 * Optional — powers the detail page's price chart. Empty array (not null)
 * on any failure, so the page can render an honest "no chart data" empty
 * state without treating that as an asset-not-found case, which only
 * `getAssetCore` failing triggers.
 */
async function getHistoricalPrices(fmpSymbol: string): Promise<AssetChartPoint[]> {
  if (!serverEnv.VITE_FMP_API_KEY) return [];
  const url = `https://financialmodelingprep.com/stable/historical-price-eod/light?symbol=${encodeURIComponent(fmpSymbol)}&apikey=${serverEnv.VITE_FMP_API_KEY}`;
  const data = await fetchFmpJson<{ date: string; price: number }[]>(url, {
    endpointFamily: "historical-price",
    symbol: fmpSymbol,
    timeoutMs: 6000,
  });
  if (!data) return [];
  if (!Array.isArray(data)) {
    logProviderFallback({
      provider: "fmp",
      endpointFamily: "historical-price",
      category: "empty-response",
      symbol: fmpSymbol,
    });
    return [];
  }
  // FMP returns the full history (years of daily bars), newest-first.
  // ~5 years of trading days — the same single call already returns this
  // much history, so keeping more of it (was 180) costs zero extra FMP
  // requests; the client-side timeframe selector (1W/1M/.../5Y) just
  // slices this one array, never re-fetches. Oldest-first for the chart
  // (left-to-right).
  const CHART_WINDOW_DAYS = 1300;
  return data
    .filter((entry) => typeof entry.price === "number" && typeof entry.date === "string")
    .slice(0, CHART_WINDOW_DAYS)
    .map((entry) => ({ date: entry.date, price: entry.price }))
    .reverse();
}

/**
 * Thin exported wrapper around the private `getHistoricalPrices(fmpSymbol)`
 * above — resolves a bare app-facing symbol (e.g. "BTC", "THYAO") to its FMP
 * form the same way `getAssetDetail()` does, so an external caller (the
 * Intelligence Engine's historical-volatility evaluator) can fetch just the
 * price series without paying for the full profile/ratios/financials bundle
 * `getAssetDetail()` also does. Same empty-array-on-failure contract.
 */
export async function getHistoricalPricesForSymbol(symbol: string): Promise<AssetChartPoint[]> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return [];
  const category = resolveCategory(normalized);
  const fmpSymbol = toFmpSymbol(normalized, category);
  return getHistoricalPrices(fmpSymbol);
}

/**
 * Phase 5B — the same private `getHistoricalPrices(fmpSymbol)` above,
 * resolved through `MAJOR_INDICES`' own symbol map instead of
 * `resolveCategory`/`toFmpSymbol` — an index symbol like "SPX" is NOT a
 * plain equity ticker (`toFmpSymbol` would pass it through unchanged,
 * silently querying the wrong instrument; FMP's real S&P 500 series is
 * "^GSPC", already defined in `MAJOR_INDICES`). No new FMP endpoint: this
 * calls the exact same `historical-price-eod/light` request every other
 * historical-price function in this file already makes, just for a
 * benchmark instead of a holding. Powers Phase 5B's benchmark-relative-
 * return/correlation market intelligence. Same empty-array-on-failure
 * contract (an unknown `indexSymbol` also resolves to `[]`, never throws).
 */
export async function getHistoricalPricesForIndex(indexSymbol: string): Promise<AssetChartPoint[]> {
  const index = MAJOR_INDICES.find((item) => item.symbol === indexSymbol);
  if (!index) return [];
  return getHistoricalPrices(index.fmpSymbol);
}

const DETAIL_CACHE_TTL_MS = 120_000;
const detailCache = new Map<string, { detail: AssetDetailSummary; expiresAt: number }>();

/**
 * Powers `/assets/[symbol]`. `symbol` is the app's bare URL ticker (e.g.
 * "SOL", "THYAO", "AAPL") — normalized to FMP's expected format via
 * `resolveCategory`/`toFmpSymbol`, the same helpers every other quote path
 * in this file uses, so a crypto major like "SOL" resolves to "SOLUSD"
 * here too instead of a wrong equity match. Returns null only when neither
 * profile nor quote has data (confirmed live: an invalid symbol like
 * "ZZUSD" 402s on quote and returns `[]` on profile) — the caller (the
 * detail page) uses that null to render a themed "not found" UI instead of
 * the framework's raw 404.
 */
export async function getAssetDetail(symbol: string): Promise<AssetDetailSummary | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;

  const cached = detailCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.detail;
  }

  const category = resolveCategory(normalized);
  const fmpSymbol = toFmpSymbol(normalized, category);

  const core = await getAssetCore(fmpSymbol, category);
  if (!core) return null;

  const [ratios, chart, financials] = await Promise.all([
    getAssetRatios(fmpSymbol),
    getHistoricalPrices(fmpSymbol),
    getAssetFinancials(fmpSymbol),
  ]);

  const detail: AssetDetailSummary = {
    symbol: normalized,
    name: core.name,
    price: core.price,
    changePercent: core.changePercent,
    marketCap: core.marketCap,
    volume: core.volume,
    currency: core.currency,
    category,
    sentiment: deriveSentiment(core.changePercent),
    yearLow: core.yearLow,
    yearHigh: core.yearHigh,
    description: core.description,
    sector: core.sector,
    industry: core.industry,
    country: core.country,
    exchange: core.exchange,
    website: core.website,
    employees: core.employees,
    ...ratios,
    financials,
    chart,
  };

  detailCache.set(normalized, { detail, expiresAt: Date.now() + DETAIL_CACHE_TTL_MS });
  return detail;
}

export type CompanyFundamentals = {
  sector: string | null;
  industry: string | null;
  /** `0` (not `null`) means "no real value" — matches `AssetCore.marketCap`'s own existing convention (`Number(entry.marketCap) || 0`) rather than introducing a second missing-value sentinel for the same underlying field. */
  marketCap: number;
  /**
   * Phase Market Intelligence V2 — `core.volume` was already fetched by
   * `getAssetCore()` below and previously discarded; surfacing it here costs
   * zero additional FMP requests. `null` when `core.volume` is `null`/`0`
   * (no real value, e.g. the enrichment call itself 402'd on this plan —
   * see `market-data.ts`'s own quote-volume doc comments). Rides the SAME
   * `COMPANY_FUNDAMENTALS_CACHE_TTL_MS` (6h) as every other field in this
   * type — appropriate for `sector`/`marketCap`/ratios (quarterly-moving),
   * but means this is never a live intraday volume reading. Callers must
   * treat it as a single, possibly several-hours-old data point, never a
   * real-time "volume right now" claim — `market-intelligence/builder.ts`'s
   * `buildVolumeFact()` reflects this by never claiming expansion/breakout
   * from it, only the raw observed value.
   */
  volume: number | null;
  peRatio: number | null;
  eps: number | null;
  profitMargin: number | null;
  revenueGrowth: number | null;
  pbRatio: number | null;
  roe: number | null;
  roa: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  financials: AssetFinancials | null;
};

/** Sector/industry/fundamentals genuinely apply to real operating companies only — crypto has no profile data at all (confirmed live, see `getAssetCore`'s own comment) and ETFs/commodity funds have no income statement/ratios in the traditional sense. Reusing the exact same category resolution every other quote path in this file already applies, not a second classification. */
const COMPANY_FUNDAMENTALS_CATEGORIES: ReadonlySet<AssetCategory> = new Set(["us-stock", "bist"]);

/**
 * Phase 5C — the smallest normalized, server-facing wrapper Company
 * Intelligence needs: real profile/ratios/financials, WITHOUT `getAssetDetail()`'s
 * UI-oriented bundle (price/chart/sentiment/currency-for-display) and
 * crucially without re-fetching `historicalPrices` a second time (Market
 * Intelligence, Phase 5B, already fetches that per holding — calling
 * `getAssetDetail()` here would silently duplicate that FMP call for every
 * enriched holding). Reuses `getAssetCore`/`getAssetRatios`/`getAssetFinancials`
 * verbatim — no duplicated FMP endpoint logic, no new endpoint. Returns
 * `null` for a category with no real fundamentals concept (crypto/ETF/
 * commodity/BIST-unsupported) before any fetch happens at all — zero FMP
 * cost for an asset this was never going to apply to — and also `null` on
 * a genuine fetch failure, exactly like `getAssetCore` itself. Never
 * throws, never fabricates a value: every field mirrors `getAssetCore`/
 * `getAssetRatios`/`getAssetFinancials`'s own null-on-missing discipline.
 */
export async function getCompanyFundamentals(symbol: string): Promise<CompanyFundamentals | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;

  const category = resolveCategory(normalized);
  if (!COMPANY_FUNDAMENTALS_CATEGORIES.has(category)) return null;

  const fmpSymbol = toFmpSymbol(normalized, category);
  const core = await getAssetCore(fmpSymbol, category);
  if (!core) return null;

  const [ratios, financials] = await Promise.all([
    getAssetRatios(fmpSymbol),
    getAssetFinancials(fmpSymbol),
  ]);

  return {
    sector: core.sector,
    industry: core.industry,
    marketCap: core.marketCap,
    volume: core.volume || null,
    ...ratios,
    financials,
  };
}

/**
 * Phase 5C — a dedicated, longer-lived cache for `getCompanyFundamentals()`
 * results, separate from `detailCache` above. Sector/ratios/financial
 * statements change at most quarterly — the existing 120s `detailCache` TTL
 * exists to keep Asset Detail's PRICE display reasonably fresh (mixed into
 * the same cached bundle), not because fundamentals themselves are
 * volatile. This cache is purely additive: it changes nothing about
 * `getAssetDetail()`/`detailCache`'s own existing 120s behavior — Asset
 * Detail is unaffected. 6 hours is an order of magnitude longer than the
 * existing 120s tier while still refreshing within a trading day, a
 * deliberately conservative middle ground rather than a multi-day TTL.
 */
const COMPANY_FUNDAMENTALS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const companyFundamentalsCache = new Map<
  string,
  { fundamentals: CompanyFundamentals | null; expiresAt: number }
>();

/** Cached wrapper around `getCompanyFundamentals()` — the one entry point `features/company-intelligence/` should actually call. A `null` result (category-excluded or fetch failure) is cached too, same TTL, so a repeatedly-selected ineligible/failing symbol within one process doesn't retry every request. */
export async function getCachedCompanyFundamentals(
  symbol: string,
): Promise<CompanyFundamentals | null> {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;

  const cached = companyFundamentalsCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.fundamentals;
  }

  const fundamentals = await getCompanyFundamentals(normalized);
  companyFundamentalsCache.set(normalized, {
    fundamentals,
    expiresAt: Date.now() + COMPANY_FUNDAMENTALS_CACHE_TTL_MS,
  });
  return fundamentals;
}

export type MarketDataHealth = {
  fmpKeyConfigured: boolean;
  cacheTtlSeconds: {
    quote: number;
    search: number;
    popular: number;
    assetDetail: number;
  };
};

/**
 * Powers the admin panel's System Health card — real config/TTL state, not
 * a synthetic "up/down" ping (this service has no persistent connection to
 * FMP to probe; every call is a one-off HTTP request already covered by the
 * per-function try/catch + simulated-fallback behavior throughout this
 * file). "Configured" only confirms the key is present, not that it's
 * currently valid/within quota — an admin reading "configured" alongside a
 * suspiciously low daily call count is the actual signal for that.
 */
export function getMarketDataHealth(): MarketDataHealth {
  return {
    fmpKeyConfigured: Boolean(serverEnv.VITE_FMP_API_KEY),
    cacheTtlSeconds: {
      quote: CACHE_TTL_MS / 1000,
      search: SEARCH_CACHE_TTL_MS / 1000,
      popular: POPULAR_CACHE_TTL_MS / 1000,
      assetDetail: DETAIL_CACHE_TTL_MS / 1000,
    },
  };
}
