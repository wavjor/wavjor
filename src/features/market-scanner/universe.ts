import "server-only";
import { getPopularAssets, type CryptoFetchCycleMetrics } from "@/lib/market-data";
import { getCryptoTier2RotationCandidates } from "@/features/market-scanner/crypto-discovery";
import {
  MARKET_UNIVERSE_COVERAGE,
  type MarketUniverseAssetClass,
  type MarketUniverseCandidate,
} from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Phase 7 — the Market Universe stage.
 * `getPopularAssets()` (`lib/market-data.ts`) is reused verbatim as the
 * SYMBOL DISCOVERY source (never a second provider integration): `us-stock`
 * resolves through FMP's real `/stable/most-actives` (genuine
 * unknown-to-the-user discovery, no user-tracking dependency at all), the
 * three `LIMITED` classes resolve through its curated lists. Only the
 * symbol/name/category are read from that call — its own price/change
 * fields are intentionally NOT reused here, since `LiveAssetSummary` can
 * silently carry a simulated-baseline fallback with no field to tell it
 * apart from a real quote (see that module's `POPULAR_SIMULATED_BASELINE`).
 * `cheap-pulse.ts` re-prices every candidate through `getQuotes()` instead,
 * which DOES carry `MarketQuote.isSimulated` — the one honest source of
 * truth this pipeline trusts for provenance.
 *
 * `forex`/`indices` are `UNAVAILABLE` (see `types.ts`) and are never
 * queried — an empty, explicitly-labeled result, not a silent omission.
 */

const UNIVERSE_ASSET_CLASSES: MarketUniverseAssetClass[] = [
  "us-stock",
  "etf",
  "crypto",
  "commodity",
  "bist",
];

/** Hard ceiling on total universe size per scan — bounds every downstream stage's worst-case cost. */
export const MAX_UNIVERSE_SIZE = 100;

function toPopularAssetsCategory(
  assetClass: MarketUniverseAssetClass,
): "us-stock" | "etf" | "crypto" | "commodity" | "bist" {
  return assetClass as "us-stock" | "etf" | "crypto" | "commodity" | "bist";
}

/**
 * Fetches every `SUPPORTED`/`LIMITED` asset class's candidate list in
 * parallel (5 calls, each already cached ~300s by `getPopularAssets()`
 * itself), deduplicates by symbol (a symbol appearing in more than one
 * category keeps its first-seen classification), and bounds the total to
 * `MAX_UNIVERSE_SIZE`. A single category's fetch failing degrades to an
 * empty list for that category only (`getPopularAssets` already fails
 * closed to `[]`, never throws) — never blocks the rest of the universe.
 */
export async function getMarketUniverseCandidates(): Promise<MarketUniverseCandidate[]> {
  const results = await Promise.all(
    UNIVERSE_ASSET_CLASSES.map(async (assetClass) => {
      const assets = await getPopularAssets(toPopularAssetsCategory(assetClass));
      return assets.map((asset): MarketUniverseCandidate => ({
        symbol: asset.symbol,
        name: asset.name,
        assetClass,
        coverage: MARKET_UNIVERSE_COVERAGE[assetClass],
      }));
    }),
  );

  const bySymbol = new Map<string, MarketUniverseCandidate>();
  for (const list of results) {
    for (const candidate of list) {
      if (!bySymbol.has(candidate.symbol)) bySymbol.set(candidate.symbol, candidate);
    }
  }

  return Array.from(bySymbol.values()).slice(0, MAX_UNIVERSE_SIZE);
}

/**
 * Radar Crypto Coverage Expansion — the Global Scanner's REAL default
 * universe fetcher (wired into `background-orchestration/service.ts`'s one
 * `runMarketScanner()` call site). Deliberately a SEPARATE function from
 * `getMarketUniverseCandidates()` (left completely untouched) rather than
 * folding TIER 2 crypto into that function's own `MAX_UNIVERSE_SIZE`-capped
 * union: `us-stock`'s real `most-actives` discovery can itself return
 * enough candidates to fill most of that shared 100-slot cap, and TIER 2
 * crypto should never have to compete with equities/ETFs for the same
 * budget — it gets its OWN bounded allowance
 * (`CRYPTO_TIER2_WINDOW_SIZE`, additive on top of the existing cap) instead.
 * A TIER 2 fetch failure degrades to zero extra crypto candidates for this
 * cycle (never throws, never blocks the base universe) — the base
 * `getMarketUniverseCandidates()` result (still including TIER 1 crypto)
 * is always returned regardless.
 */
export async function getMarketUniverseCandidatesWithCryptoDiscovery(
  evaluatedAt: string = new Date().toISOString(),
  cryptoMetrics?: CryptoFetchCycleMetrics,
): Promise<MarketUniverseCandidate[]> {
  const [base, cryptoTier2] = await Promise.all([
    getMarketUniverseCandidates(),
    getCryptoTier2RotationCandidates(evaluatedAt, cryptoMetrics).catch((error) => {
      console.error(
        "[market-scanner/universe] crypto TIER 2 rotation failed — continuing with the base universe only",
        error,
      );
      return [];
    }),
  ]);

  const bySymbol = new Map(base.map((candidate) => [candidate.symbol, candidate]));
  for (const candidate of cryptoTier2) {
    if (!bySymbol.has(candidate.symbol)) bySymbol.set(candidate.symbol, candidate);
  }
  return Array.from(bySymbol.values());
}
