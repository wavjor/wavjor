import "server-only";
import { serverEnv } from "@/lib/env.server";
import {
  ALL_FRED_SERIES_IDS,
  FRED_LEVEL_SERIES,
  FRED_YOY_INFLATION_SERIES,
} from "@/features/macro-intelligence/catalog";

/**
 * Phase 5E — the ONE adapter/normalization boundary between FRED's raw HTTP
 * response shape and everything else in this feature. Raw provider payloads
 * (FRED's `{ observations: [{ date, value }] }` JSON, `value` as a string,
 * `"."` as FRED's own missing-data sentinel) never cross this file —
 * `builder.ts`/`metrics.ts` only ever see the normalized `FredObservation[]`
 * this module produces.
 *
 * Configuration boundary: `FRED_API_KEY` is optional (see
 * `lib/env.server.ts`). Never requested/invented by this phase — when
 * unset, `isFredConfigured()` returns `false` and every fetch degrades to
 * `null` (no network attempt at all), never a fabricated observation.
 */

const FRED_BASE_URL = "https://api.stlouisfed.org/fred/series/observations";
const FRED_TIMEOUT_MS = 6000;

/** FRED's own missing-observation sentinel — never coerced to `0` or dropped silently without this explicit check. */
const FRED_MISSING_VALUE = ".";

export type FredObservation = { date: string; value: number };

export function isFredConfigured(): boolean {
  return Boolean(serverEnv.FRED_API_KEY);
}

/**
 * Pure parsing of FRED's raw observations array — deliberately exported and
 * network-free so malformed/stale-shaped provider responses can be unit
 * tested directly without a real HTTP call. Filters out the `"."` missing
 * sentinel, any entry with a non-numeric `value`, and any entry missing a
 * string `date` — a malformed entry is silently skipped, never coerced into
 * a fabricated `0`. Always returns ascending-by-date order, independent of
 * whatever order the raw payload arrived in.
 */
export function parseFredObservations(rawObservations: unknown): FredObservation[] {
  if (!Array.isArray(rawObservations)) return [];

  const parsed: FredObservation[] = [];
  for (const entry of rawObservations) {
    if (typeof entry !== "object" || entry === null) continue;
    const date = (entry as Record<string, unknown>).date;
    const rawValue = (entry as Record<string, unknown>).value;
    if (typeof date !== "string" || typeof rawValue !== "string") continue;
    if (rawValue === FRED_MISSING_VALUE) continue;
    const value = Number(rawValue);
    if (!Number.isFinite(value)) continue;
    parsed.push({ date, value });
  }

  return parsed.sort((a, b) => a.date.localeCompare(b.date));
}

async function fetchFredSeriesRaw(
  seriesId: string,
  limit: number,
): Promise<FredObservation[] | null> {
  if (!serverEnv.FRED_API_KEY) return null;

  const url = `${FRED_BASE_URL}?series_id=${encodeURIComponent(seriesId)}&api_key=${serverEnv.FRED_API_KEY}&file_type=json&sort_order=desc&limit=${limit}`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(FRED_TIMEOUT_MS) });
    if (!response.ok) return null;
    const data = await response.json();
    const observations = parseFredObservations((data as { observations?: unknown }).observations);
    return observations.length > 0 ? observations : null;
  } catch {
    return null;
  }
}

/** Macro series change slowly — same 6h cache TTL convention `lib/market-data.ts`'s `getCachedCompanyFundamentals()` already established for slow-moving fundamentals data. */
const FRED_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type FredCacheEntry = { observations: FredObservation[] | null; expiresAt: number };
const fredSeriesCache = new Map<string, FredCacheEntry>();

/**
 * The one entry point macro-intelligence should call. Caches a `null`
 * result (unconfigured or a real fetch failure) at the same TTL as a
 * successful one, so a cold/failing series doesn't retry on every request
 * within one warm process — mirrors `getCachedCompanyFundamentals()`'s
 * exact shape.
 */
export async function fetchFredObservations(
  seriesId: string,
  limit: number,
): Promise<FredObservation[] | null> {
  const cacheKey = `${seriesId}:${limit}`;
  const cached = fredSeriesCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.observations;
  }

  const observations = await fetchFredSeriesRaw(seriesId, limit);
  fredSeriesCache.set(cacheKey, { observations, expiresAt: Date.now() + FRED_CACHE_TTL_MS });
  return observations;
}

const HISTORY_DEPTH_BY_SERIES_ID = new Map<string, number>([
  ...FRED_LEVEL_SERIES.map((definition) => [definition.seriesId, definition.historyDepth] as const),
  ...FRED_YOY_INFLATION_SERIES.map(
    (definition) => [definition.seriesId, definition.historyDepth] as const,
  ),
]);

/**
 * Fetches every V1 FRED series in parallel, once. Exactly `ALL_FRED_SERIES_IDS.length`
 * (10) real HTTP requests worst case on a cache-cold run when configured —
 * zero when `isFredConfigured()` is `false` (`fetchFredSeriesRaw` short-circuits
 * before any `fetch()` call). The single entry point `fact-builder.ts` calls;
 * no other module in this app fetches a FRED series directly.
 */
export async function fetchAllFredSeries(): Promise<Map<string, FredObservation[] | null>> {
  const results = await Promise.all(
    ALL_FRED_SERIES_IDS.map(async (seriesId) => {
      const historyDepth = HISTORY_DEPTH_BY_SERIES_ID.get(seriesId) ?? 3;
      const observations = await fetchFredObservations(seriesId, historyDepth);
      return [seriesId, observations] as const;
    }),
  );
  return new Map(results);
}
