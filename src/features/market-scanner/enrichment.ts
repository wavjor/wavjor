import "server-only";
import { getHistoricalPricesForSymbol } from "@/lib/market-data";
import { computeMomentum } from "@/features/market-intelligence/metrics";
import type { CheapPulseSnapshot, SelectiveEnrichment } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Phase 7 — the Selective Enrichment stage. Runs
 * ONLY over candidates the (cheap, zero-I/O) filter stage already selected
 * — this is the expensive step (one historical-price fetch per candidate),
 * and its cost is bounded by `MAX_FILTERED_CANDIDATES`
 * (`candidate-filter.ts`), never by the full universe size. Reuses
 * `market-intelligence/metrics.ts`'s already-existing, already-tested
 * `computeMomentum()` — never a second momentum formula.
 */
const ENRICHMENT_MOMENTUM_WINDOW_TRADING_DAYS = 20;

export async function enrichCandidate(pulse: CheapPulseSnapshot): Promise<SelectiveEnrichment> {
  const closes = await getHistoricalPricesForSymbol(pulse.symbol);
  const momentumPercent = computeMomentum(closes, ENRICHMENT_MOMENTUM_WINDOW_TRADING_DAYS);

  return {
    momentumPercent,
    momentumWindowTradingDays: ENRICHMENT_MOMENTUM_WINDOW_TRADING_DAYS,
    reasonCodes:
      momentumPercent === null
        ? ["enrichment:insufficient-history"]
        : [`enrichment:momentum=${momentumPercent.toFixed(1)}%`],
  };
}

/** One `enrichCandidate` call per qualifying pulse, run concurrently — bounded by the caller's already-filtered, capped input. */
export async function enrichCandidates(
  pulses: CheapPulseSnapshot[],
): Promise<Map<string, SelectiveEnrichment>> {
  const results = await Promise.all(
    pulses.map(async (pulse) => [pulse.symbol, await enrichCandidate(pulse)] as const),
  );
  return new Map(results);
}
