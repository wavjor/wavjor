import "server-only";
import { getHistoricalPricesForIndex } from "@/lib/market-data";
import { DEFAULT_REGIME_INDEX_SYMBOL, classifyMarketRegime } from "@/features/market-regime/service";
import type { MarketRegimeClassification } from "@/features/market-regime/types";

/**
 * Wavjor Radar Expansion — the live wiring `market_regime_lab_v1`'s own
 * migration comment explicitly deferred ("deliberately NOT wired into any
 * pg_cron job or the live background-orchestration runner in this pass").
 *
 * Deliberately NOT the `market_regime_snapshots` table (staff-only RLS,
 * admin-triggered by design — reading it from every user's Radar/
 * Opportunities request would mean either a service-role read on a hot
 * per-request path, or opening its RLS to every authenticated user, both
 * bigger changes than this needs) and NOT a new migration. Regime is a
 * shared, user-independent market fact, so it reuses this codebase's own
 * established pattern for exactly that (`lib/market-data.ts`'s
 * `getMarketIndices()`/`getPopularAssets()`: one bounded provider call,
 * one shared in-memory TTL cache, best-effort across a warm serverless
 * instance — never a per-request/per-user fetch multiplier). Same
 * `classifyMarketRegime()`/`getHistoricalPricesForIndex()` the Research
 * Lab already uses — zero new provider integration, zero new symbol.
 *
 * Fails closed to `null` on any fetch/parse problem — a caller must treat
 * `null` as `REGIME_UNKNOWN` (`alignment.ts`), never a fabricated regime.
 */

const REGIME_CACHE_TTL_MS = 20 * 60 * 1000; // matches GLOBAL_MARKET_SCAN's ~20min cadence
let regimeCache: { classification: MarketRegimeClassification; expiresAt: number } | null = null;

export async function getLiveMarketRegimeContext(
  now: string = new Date().toISOString(),
): Promise<MarketRegimeClassification | null> {
  const nowMs = Date.now();
  if (regimeCache && regimeCache.expiresAt > nowMs) {
    return regimeCache.classification;
  }

  try {
    const closes = await getHistoricalPricesForIndex(DEFAULT_REGIME_INDEX_SYMBOL);
    if (closes.length === 0) return regimeCache?.classification ?? null;

    const classification = classifyMarketRegime({
      closes,
      now,
      indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL,
    });
    regimeCache = { classification, expiresAt: nowMs + REGIME_CACHE_TTL_MS };
    return classification;
  } catch (error) {
    console.error("[market-regime/live] getLiveMarketRegimeContext() failed — degrading to REGIME_UNKNOWN", error);
    // A stale cached read is still more honest than nothing, as long as
    // it's real — never fabricate a fresh-looking classification on failure.
    return regimeCache?.classification ?? null;
  }
}
