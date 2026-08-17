import "server-only";
import { getCryptoQuotesForSymbols, type CryptoFetchCycleMetrics } from "@/lib/market-data";
import type { MarketUniverseCandidate } from "@/features/market-scanner/types";

/**
 * Radar Crypto Coverage Expansion — TIER 2 (rotating discovery), see
 * `lib/market-data.ts`'s `getCryptoQuotesForSymbols` doc comment for why
 * this is a hand-verified 40-symbol pool rather than a blind scan of FMP's
 * full crypto directory. Every symbol below was cross-checked live against
 * `/stable/cryptocurrency-list` (confirmed to exist under this exact
 * `<TICKER>USD` FMP symbol) AND spot-quote-tested (confirmed a real,
 * non-402 `/stable/quote` response) during this audit — never added from
 * memory alone.
 *
 * TIER 1 (`lib/market-data.ts`'s `CURATED_POPULAR.crypto`, 12 symbols) is
 * fetched every scan cycle. This TIER 2 pool is larger (40 symbols) but
 * ROTATED — only `CRYPTO_TIER2_WINDOW_SIZE` of them are actually quoted on
 * any one cycle, so per-cycle provider cost stays bounded regardless of
 * pool size, while the full pool gets a turn over consecutive cycles
 * (`selectCryptoRotationWindow`'s own doc comment has the exact math).
 */
export const CRYPTO_TIER2_SYMBOLS: { symbol: string; name: string }[] = [
  { symbol: "ATOM", name: "Cosmos" },
  { symbol: "XLM", name: "Stellar" },
  { symbol: "ETC", name: "Ethereum Classic" },
  { symbol: "FIL", name: "Filecoin" },
  { symbol: "APT", name: "Aptos" },
  { symbol: "ARB", name: "Arbitrum" },
  { symbol: "OP", name: "Optimism" },
  { symbol: "NEAR", name: "NEAR Protocol" },
  { symbol: "ICP", name: "Internet Computer" },
  { symbol: "HBAR", name: "Hedera" },
  { symbol: "VET", name: "VeChain" },
  { symbol: "ALGO", name: "Algorand" },
  { symbol: "SAND", name: "The Sandbox" },
  { symbol: "MANA", name: "Decentraland" },
  { symbol: "AAVE", name: "Aave" },
  { symbol: "MKR", name: "Maker" },
  { symbol: "CRV", name: "Curve DAO Token" },
  { symbol: "LDO", name: "Lido DAO" },
  { symbol: "RUNE", name: "THORChain" },
  { symbol: "FTM", name: "Sonic (prev. FTM)" },
  { symbol: "GRT", name: "The Graph" },
  { symbol: "EGLD", name: "MultiversX" },
  { symbol: "XMR", name: "Monero" },
  { symbol: "BCH", name: "Bitcoin Cash" },
  { symbol: "XTZ", name: "Tezos" },
  { symbol: "THETA", name: "Theta Network" },
  { symbol: "EOS", name: "EOS" },
  { symbol: "KAVA", name: "Kava" },
  { symbol: "ZEC", name: "Zcash" },
  { symbol: "DASH", name: "Dash" },
  { symbol: "IOTA", name: "IOTA" },
  { symbol: "NEO", name: "Neo" },
  { symbol: "WAVES", name: "Waves" },
  { symbol: "CHZ", name: "Chiliz" },
  { symbol: "ENJ", name: "Enjin Coin" },
  { symbol: "GALA", name: "Gala" },
  { symbol: "IMX", name: "Immutable" },
  { symbol: "SUI", name: "Sui" },
  { symbol: "INJ", name: "Injective" },
  { symbol: "SEI", name: "Sei" },
];

/** Bounds per-cycle provider cost: this many TIER 2 quote calls per scan, regardless of pool size. Conservative, documented, easy to raise later. */
export const CRYPTO_TIER2_WINDOW_SIZE = 15;
/** How often the rotation window advances — matches this pipeline's own scan cadence order of magnitude (Background Orchestration runs on a ~20-minute tick; one full TIER 2 pass every ~3 cycles keeps a symbol from going more than ~1 hour without a turn). */
export const CRYPTO_TIER2_ROTATION_PERIOD_MS = 20 * 60 * 1000;

/**
 * Deterministic, pure, stateless windowed rotation — no persisted cursor,
 * no drift risk if a cycle is skipped/delayed: `cycleIndex` alone decides
 * the window, so the SAME timestamp always selects the SAME window
 * (testable, and safe to call from multiple places without coordination).
 * Wraps around the pool (a window can straddle the end and restart at 0),
 * so every symbol gets an equal turn over `ceil(pool.length / windowSize)`
 * consecutive cycles.
 */
export function selectCryptoRotationWindow<T>(pool: T[], cycleIndex: number, windowSize: number): T[] {
  if (pool.length === 0 || windowSize <= 0) return [];
  if (windowSize >= pool.length) return pool;

  // Advances by `windowSize` (not 1) per cycle — that's what makes the pool
  // fully covered in `ceil(pool.length / windowSize)` cycles instead of
  // `pool.length` cycles.
  const start = (((cycleIndex * windowSize) % pool.length) + pool.length) % pool.length;
  const window: T[] = [];
  for (let i = 0; i < windowSize; i++) {
    window.push(pool[(start + i) % pool.length]);
  }
  return window;
}

/** Derives a stable cycle index from wall-clock time — see `selectCryptoRotationWindow`'s doc comment for why this needs no persisted state. */
export function cryptoRotationCycleIndex(evaluatedAt: string, now: number = Date.parse(evaluatedAt)): number {
  return Math.floor(now / CRYPTO_TIER2_ROTATION_PERIOD_MS);
}

/**
 * The I/O wrapper `market-scanner`'s universe stage calls: selects this
 * cycle's TIER 2 window, fetches real quotes for exactly those symbols
 * (never the full 40-symbol pool in one call), and shapes the result as
 * `MarketUniverseCandidate[]` — `coverage: "SUPPORTED"` here (not
 * `MARKET_UNIVERSE_COVERAGE.crypto`'s existing `"LIMITED"`, which describes
 * TIER 1's smaller fixed set) since this pool is explicitly real-verified
 * and rotates, closer in spirit to a genuine discovery list than a fixed
 * curated handful — still never claims to be the FULL market the way
 * `us-stock`'s real `most-actives` discovery is.
 */
export async function getCryptoTier2RotationCandidates(
  evaluatedAt: string,
  metrics?: CryptoFetchCycleMetrics,
): Promise<MarketUniverseCandidate[]> {
  const cycleIndex = cryptoRotationCycleIndex(evaluatedAt);
  const window = selectCryptoRotationWindow(CRYPTO_TIER2_SYMBOLS, cycleIndex, CRYPTO_TIER2_WINDOW_SIZE);
  if (window.length === 0) return [];

  // `getCryptoQuotesForSymbols` never falls back to a simulated baseline
  // (see its own doc comment) — every entry it returns already passed a
  // real, non-402 FMP quote, so no further provenance filter is needed here.
  const quotes = await getCryptoQuotesForSymbols(window, metrics);
  return quotes.map((quote) => ({
    symbol: quote.symbol,
    name: quote.name,
    assetClass: "crypto" as const,
    coverage: "SUPPORTED" as const,
  }));
}
