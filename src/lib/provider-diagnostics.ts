import "server-only";

/**
 * Provider fallback observability — pure logging, zero behavior change.
 * `lib/market-data.ts` and `lib/news-data.ts` already fall back to
 * simulated/mock data on any provider failure (correct, fail-closed
 * behavior that must never change); the gap this closes is that every
 * fallback path previously discarded the actual reason (HTTP status,
 * timeout, malformed body) before returning null/empty/simulated — so a
 * genuine new failure (auth expiry, a newly-restricted endpoint, a rate
 * limit) was indistinguishable from an already-known, accepted restriction
 * without manual production probing.
 *
 * Never logs: API keys, Authorization headers, full response bodies, user
 * IDs, or portfolio data — only the shape of the failure.
 */

export type ProviderFailureCategory =
  | "auth"
  | "plan-restricted"
  | "rate-limit"
  | "timeout"
  | "network"
  | "malformed-response"
  | "empty-response";

/** Maps an HTTP status to a failure category. Any non-2xx status not explicitly called out (404, 5xx, etc.) buckets to "network" — the closest fit among the required category set. */
export function classifyProviderResponseStatus(status: number): ProviderFailureCategory {
  if (status === 401) return "auth";
  if (status === 402 || status === 403) return "plan-restricted";
  if (status === 429) return "rate-limit";
  return "network";
}

/** Classifies a thrown fetch/parse error — `AbortSignal.timeout()` rejects with a `TimeoutError` (or, in some runtimes, an `AbortError`); anything else is a genuine network failure. */
export function classifyProviderFetchError(error: unknown): ProviderFailureCategory {
  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return "timeout";
  }
  return "network";
}

export type ProviderFallbackLogEntry = {
  provider: string;
  endpointFamily: string;
  category: ProviderFailureCategory;
  status: number | null;
  symbol: string | null;
  timestamp: string;
};

/**
 * Logs one sanitized provider-fallback diagnostic and returns the entry
 * (so callers/tests can assert on it directly rather than parsing
 * `console.error`'s formatted output). Never throws, never makes a network
 * or database call — this is observability only.
 */
export function logProviderFallback(params: {
  provider: string;
  endpointFamily: string;
  category: ProviderFailureCategory;
  status?: number;
  symbol?: string;
}): ProviderFallbackLogEntry {
  const entry: ProviderFallbackLogEntry = {
    provider: params.provider,
    endpointFamily: params.endpointFamily,
    category: params.category,
    status: params.status ?? null,
    symbol: params.symbol ?? null,
    timestamp: new Date().toISOString(),
  };
  console.error("[provider-fallback]", entry);
  return entry;
}
