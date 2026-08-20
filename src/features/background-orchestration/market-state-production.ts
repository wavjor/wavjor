import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import { getHistoricalPricesForIndex, getHistoricalPricesForSymbol } from "@/lib/market-data";
import { SECTOR_BENCHMARK_CATALOG } from "@/features/sector-intelligence/catalog";
import { DEFAULT_REGIME_INDEX_SYMBOL } from "@/features/market-regime/service";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import { MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY } from "@/features/feature-flags/keys";
import { buildMarketState } from "@/features/master-brain/market-intelligence/engine";
import type { SectorHistoryInput } from "@/features/master-brain/market-intelligence/sector-breadth";
import { createSupabaseShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-supabase-repository";
import {
  runShadowMarketStateGeneration,
  type MarketStateShadowGenerationResult,
} from "@/features/master-brain/shadow/market-state-shadow-service";

/**
 * Master Brain Phase 4.1 — production wiring for MarketState shadow
 * generation. Deliberately kept OUTSIDE `src/features/master-brain/`: the
 * engine and shadow modules stay zero-I/O and provider-agnostic (proven by
 * `market-intelligence/isolation.test.ts`); this file is the one place
 * that adapts real, already-fetched-elsewhere market data into the
 * engine's input shape, mirroring exactly how `persistence.ts` (not
 * anything under `master-brain/`) is the real-data adaptation boundary for
 * SetupState.
 *
 * PROVIDER BUDGET — explicitly approved, narrow exception (Phase 4.1
 * activation decision): the index-history leg (`getHistoricalPricesForIndex`)
 * costs ZERO new provider calls — `intelligence-engine/fact-builder.ts`
 * already fetches the exact same symbol (`MARKET_BENCHMARK_SYMBOL = "SPX"`
 * there, `DEFAULT_REGIME_INDEX_SYMBOL = "SPX"` here) on every single
 * USER_EVALUATION tick, so this call is a near-certain hit on
 * `lib/market-data.ts`'s own existing per-symbol cache. The sector-history
 * leg (`getGlobalSectorObservations` below) IS a genuinely new, bounded,
 * globally-shared fetch — the fixed 11-symbol `SECTOR_BENCHMARK_CATALOG`
 * universe, fetched at most once per `SECTOR_OBSERVATION_CACHE_TTL_MS`
 * (matches `FMP_REVALIDATE_SECONDS`'s own 600s convention), globally
 * shared across every caller within that window — never per-user, never
 * unbounded. See the Phase 4.1 report's own PROVIDER_COST section for the
 * calculated worst-case call volume this adds.
 */

const SECTOR_OBSERVATION_CACHE_TTL_MS = 600_000;

export type SectorObservationCounters = {
  /** Always the fixed catalog size (11 unique ETF symbols) — never grows; a hard invariant, not a measured value. */
  sectorsInUniverse: number;
  /** `true` when this call was served from this module's own cache without touching `getHistoricalPricesForSymbol` at all. */
  cacheHit: boolean;
  /**
   * How many `getHistoricalPricesForSymbol()` calls this module issued.
   * NOTE: this observes THIS module's own cache layer only — it is not
   * proof of the true underlying FMP HTTP request count, since
   * `getHistoricalPricesForSymbol` has its own independent cache
   * (`lib/market-data.ts`'s per-symbol in-memory + Next Data Cache,
   * `revalidate: 600`) that may itself still be warm even when this counter
   * reports a "provider request issued" from this layer's point of view.
   */
  providerRequestsIssued: number;
  /** How many of the 11 sectors actually returned non-empty history this run — a real, honest partial-coverage signal, never assumed to be 11. */
  sectorsAvailable: number;
};

let sectorObservationCache: { histories: SectorHistoryInput[]; expiresAt: number } | null = null;
let lastSectorObservationCounters: SectorObservationCounters = {
  sectorsInUniverse: 0,
  cacheHit: false,
  providerRequestsIssued: 0,
  sectorsAvailable: 0,
};

/** Deduplicated by ETF symbol (`Financials`/`Financial Services` share `XLF`) — the exact same fixed 11-symbol universe `market-intelligence/sector-breadth.ts` itself iterates, never a superset. */
function uniqueCatalogEntries() {
  const seen = new Set<string>();
  return SECTOR_BENCHMARK_CATALOG.filter((entry) => {
    if (seen.has(entry.benchmarkSymbol)) return false;
    seen.add(entry.benchmarkSymbol);
    return true;
  });
}

/**
 * The ONE bounded, globally-shared fetch of the fixed sector-ETF universe.
 * Never called from `USER_EVALUATION` — only from the GLOBAL_MARKET_SCAN
 * executor (`service.ts`), so this is O(1) per tick, never O(users). A
 * per-sector fetch failure degrades that sector to `closes: []` (missing
 * stays missing — `sector-breadth.ts` already treats this as "not
 * covered", never fabricated) rather than failing the whole batch;
 * `getHistoricalPricesForSymbol` itself never throws (its own documented
 * contract), so no try/catch is needed here to achieve that.
 */
export async function getGlobalSectorObservations(): Promise<SectorHistoryInput[]> {
  const entries = uniqueCatalogEntries();
  const nowMs = Date.now();

  if (sectorObservationCache && sectorObservationCache.expiresAt > nowMs) {
    lastSectorObservationCounters = {
      sectorsInUniverse: entries.length,
      cacheHit: true,
      providerRequestsIssued: 0,
      sectorsAvailable: sectorObservationCache.histories.filter((h) => h.closes.length > 0).length,
    };
    return sectorObservationCache.histories;
  }

  const histories: SectorHistoryInput[] = await Promise.all(
    entries.map(async (entry) => ({
      sector: entry.sector,
      benchmarkSymbol: entry.benchmarkSymbol,
      closes: await getHistoricalPricesForSymbol(entry.benchmarkSymbol),
    })),
  );

  sectorObservationCache = { histories, expiresAt: nowMs + SECTOR_OBSERVATION_CACHE_TTL_MS };
  lastSectorObservationCounters = {
    sectorsInUniverse: entries.length,
    cacheHit: false,
    providerRequestsIssued: entries.length,
    sectorsAvailable: histories.filter((h) => h.closes.length > 0).length,
  };
  return histories;
}

export function getLastSectorObservationCounters(): SectorObservationCounters {
  return lastSectorObservationCounters;
}

/**
 * Resolved ONCE per GLOBAL_MARKET_SCAN tick (mirrors
 * `resolveShadowSetupStateGenerationForProduction`'s exact discipline).
 * Reads `MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY` once; when disabled,
 * returns `undefined` and NEITHER the index fetch NOR the sector fetch
 * ever runs — the flag gates the entire computation, not just the
 * persistence step.
 */
export async function resolveShadowMarketStateGenerationForProduction(
  adminClient: SupabaseClient<Database>,
): Promise<((params: { now: string }) => Promise<MarketStateShadowGenerationResult>) | undefined> {
  const enabled = await isFeatureFlagEnabled({
    key: MASTER_BRAIN_MARKET_STATE_SHADOW_FLAG_KEY,
    client: adminClient,
  });
  if (!enabled) return undefined;

  const repository = createSupabaseShadowMarketStateRepository({
    client: adminClient,
    adminClient,
  });

  return async ({ now }) => {
    try {
      const [indexCloses, sectorHistories, existing] = await Promise.all([
        getHistoricalPricesForIndex(DEFAULT_REGIME_INDEX_SYMBOL),
        getGlobalSectorObservations(),
        repository.getLatest(),
      ]);
      const marketState = buildMarketState({
        now,
        indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL,
        indexCloses,
        sectorHistories,
        previous: existing?.state ?? null,
      });
      return await runShadowMarketStateGeneration({ marketState, repository });
    } catch (error) {
      console.error(
        "[background-orchestration/market-state-production] MarketState build failed before reaching the shadow service — isolated, does not affect GLOBAL_MARKET_SCAN or any live pipeline",
        error,
      );
      return {
        attempted: 1,
        produced: false,
        processed: false,
        material: false,
        staleWriteRejected: false,
        persistenceFailure: true,
        reasonCodes: [],
      };
    }
  };
}
