import "server-only";
import { getQuotes } from "@/lib/market-data";
import type { CheapPulseSnapshot, MarketUniverseCandidate } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Phase 7 — the Cheap Pulse stage. ONE batched
 * `getQuotes()` call for the entire universe (no per-symbol historical
 * fetch — that's `enrichment.ts`'s job, and only for candidates that pass
 * the filter). `MarketQuote.isSimulated` is the one honest provenance
 * source this pipeline trusts (see `universe.ts`'s own doc comment on why
 * `getPopularAssets()`'s own price fields are never reused here).
 *
 * A universe candidate with no real quote available at all (an unknown
 * ticker `getQuotes()` can't resolve) is DROPPED, not fabricated — fail
 * closed.
 */
export async function getCheapPulse(
  candidates: MarketUniverseCandidate[],
  evaluatedAt: string,
): Promise<CheapPulseSnapshot[]> {
  if (candidates.length === 0) return [];

  const quotes = await getQuotes(candidates.map((candidate) => candidate.symbol));

  const pulses: CheapPulseSnapshot[] = [];
  for (const candidate of candidates) {
    const quote = quotes.get(candidate.symbol);
    if (!quote) continue;
    pulses.push({
      symbol: candidate.symbol,
      name: candidate.name,
      assetClass: candidate.assetClass,
      coverage: candidate.coverage,
      price: quote.price,
      changePercent: quote.changePercent,
      currency: quote.currency,
      isSimulated: quote.isSimulated,
      observedAt: evaluatedAt,
    });
  }
  return pulses;
}
