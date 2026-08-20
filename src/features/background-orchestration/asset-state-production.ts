import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import {
  getCompanyFundamentals,
  getHistoricalPricesForIndex,
  getHistoricalPricesForSymbol,
} from "@/lib/market-data";
import { DEFAULT_REGIME_INDEX_SYMBOL } from "@/features/market-regime/service";
import { isFeatureFlagEnabled } from "@/features/feature-flags/service";
import { MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY } from "@/features/feature-flags/keys";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import { createSupabaseShadowAssetStateRepository } from "@/features/master-brain/shadow/asset-state-supabase-repository";
import { createSupabaseShadowMarketStateRepository } from "@/features/master-brain/shadow/market-state-supabase-repository";
import {
  runShadowAssetStateGeneration,
  type ShadowAssetStateGenerationResult,
} from "@/features/master-brain/shadow/asset-state-shadow-service";
import { resolveAssetStateUniverse } from "@/features/background-orchestration/asset-state-universe";
import { getGlobalSectorObservations } from "@/features/background-orchestration/market-state-production";

/**
 * Master Brain Phase 5.1 — production wiring for AssetState shadow
 * generation. Deliberately kept OUTSIDE `src/features/master-brain/`, same
 * rationale as `market-state-production.ts`: the engine/shadow modules stay
 * zero-I/O and provider-agnostic (proven by `asset-intelligence/
 * isolation.test.ts`); this file is the one place that adapts real,
 * already-fetched-elsewhere-or-newly-fetched-here market data into
 * `buildAssetState()`'s input shape.
 *
 * PROVIDER BUDGET (Phase 5.1 activation decision — see the phase report's
 * own PROVIDER_COST section for the exact numbers this implies):
 * - `marketBenchmarkCloses` (SPX) and the sector-ETF histories are BOTH
 *   fully reused — the former is the same symbol `market-state-production.
 *   ts` (and `intelligence-engine/fact-builder.ts`) already fetches every
 *   tick, the latter is `getGlobalSectorObservations()`'s own existing
 *   cached fetch, called here (not re-fetched) so it's shared across every
 *   asset in this same tick, never fetched once per asset.
 * - Per-symbol `getHistoricalPricesForSymbol()`/`getCompanyFundamentals()`
 *   ARE a genuinely new fetch category, bounded to
 *   `MAX_ASSET_STATE_UNIVERSE_SYMBOLS` symbols, at most once per
 *   `GLOBAL_MARKET_SCAN` tick (itself bucketed to at most once per ~20
 *   minutes) — never per-user, never unbounded.
 * - `financialEvents` is honestly `[]` this activation pass — wiring a real
 *   global catalyst feed would require a new global news-fetch provider
 *   path this phase deliberately does NOT add silently (§4/§6 of the phase
 *   spec). `AssetState.catalysts` degrades honestly to "no catalysts
 *   observed" rather than fabricating one, exactly like any other missing
 *   input.
 */

async function buildInputsForSymbols(params: {
  symbols: string[];
  now: string;
  assetStateRepository: ReturnType<typeof createSupabaseShadowAssetStateRepository>;
  marketBenchmarkCloses: Awaited<ReturnType<typeof getHistoricalPricesForIndex>>;
  sectorClosesBySector: Map<string, Awaited<ReturnType<typeof getHistoricalPricesForSymbol>>>;
  marketState: AssetIntelligenceEngineInput["marketState"];
}): Promise<AssetIntelligenceEngineInput[]> {
  const {
    symbols,
    now,
    assetStateRepository,
    marketBenchmarkCloses,
    sectorClosesBySector,
    marketState,
  } = params;

  const inputs: AssetIntelligenceEngineInput[] = [];
  for (const symbol of symbols) {
    try {
      const [assetCloses, fundamentals, previousRecord] = await Promise.all([
        getHistoricalPricesForSymbol(symbol),
        getCompanyFundamentals(symbol),
        assetStateRepository.getLatest(symbol),
      ]);
      const sectorBenchmarkCloses = fundamentals?.sector
        ? (sectorClosesBySector.get(fundamentals.sector) ?? null)
        : null;

      inputs.push({
        now,
        symbol,
        assetCloses,
        indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL,
        marketBenchmarkCloses,
        sectorBenchmarkCloses,
        marketState,
        fundamentals,
        financialEvents: [],
        previous: previousRecord?.state ?? null,
      });
    } catch (error) {
      console.error(
        `[background-orchestration/asset-state-production] input assembly failed for symbol "${symbol}" — skipped, isolated, does not affect the rest of the universe`,
        error,
      );
    }
  }
  return inputs;
}

/** Extends the generic shadow-service result with universe-selection observability (Phase 5.1 activation review — "log/report how many eligible symbols were excluded by the cap"). */
export type AssetStateProductionResult = ShadowAssetStateGenerationResult & {
  universeEligibleBeforeCap: number;
  universeExcludedByCap: number;
};

function emptyGenerationResult(): AssetStateProductionResult {
  return {
    attempted: 0,
    produced: 0,
    engineFailures: 0,
    persistenceFailures: 0,
    failures: 0,
    processed: 0,
    materialTransitions: 0,
    nonMaterialEvaluations: 0,
    staleWriteRejections: 0,
    reasonCodeCounts: {},
    universeEligibleBeforeCap: 0,
    universeExcludedByCap: 0,
  };
}

/**
 * Resolved ONCE per GLOBAL_MARKET_SCAN tick (mirrors
 * `resolveShadowMarketStateGenerationForProduction`'s exact discipline).
 * Reads `MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY` once; when disabled,
 * returns `undefined` and NEITHER the universe resolution NOR any per-symbol
 * fetch ever runs — the flag gates the entire computation, not just the
 * persistence step.
 */
export async function resolveShadowAssetStateGenerationForProduction(
  adminClient: SupabaseClient<Database>,
): Promise<((params: { now: string }) => Promise<AssetStateProductionResult>) | undefined> {
  const enabled = await isFeatureFlagEnabled({
    key: MASTER_BRAIN_ASSET_STATE_SHADOW_FLAG_KEY,
    client: adminClient,
  });
  if (!enabled) return undefined;

  const assetStateRepository = createSupabaseShadowAssetStateRepository({
    client: adminClient,
    adminClient,
  });
  // Read-only use of the MarketState shadow repository — never writes here;
  // MarketState's own production wiring (`market-state-production.ts`) owns
  // all MarketState mutation.
  const marketStateRepository = createSupabaseShadowMarketStateRepository({
    client: adminClient,
    adminClient,
  });

  return async ({ now }) => {
    try {
      const [universe, marketBenchmarkCloses, sectorHistories, marketStateRecord] =
        await Promise.all([
          resolveAssetStateUniverse(adminClient),
          getHistoricalPricesForIndex(DEFAULT_REGIME_INDEX_SYMBOL),
          getGlobalSectorObservations(),
          marketStateRepository.getLatest(),
        ]);

      const sectorClosesBySector = new Map(sectorHistories.map((h) => [h.sector, h.closes]));
      const marketState = marketStateRecord?.state ?? null;

      const inputs = await buildInputsForSymbols({
        symbols: universe.symbols,
        now,
        assetStateRepository,
        marketBenchmarkCloses,
        sectorClosesBySector,
        marketState,
      });

      const result = await runShadowAssetStateGeneration({
        inputs,
        evaluatedAt: now,
        repository: assetStateRepository,
      });
      return {
        ...result,
        universeEligibleBeforeCap: universe.eligibleBeforeCap,
        universeExcludedByCap: universe.excludedByCap,
      };
    } catch (error) {
      console.error(
        "[background-orchestration/asset-state-production] AssetState batch failed before reaching the shadow service — isolated, does not affect GLOBAL_MARKET_SCAN or any live pipeline",
        error,
      );
      return emptyGenerationResult();
    }
  };
}
