import type {
  CandidateFilterResult,
  CheapPulseSnapshot,
  GlobalCandidateState,
  SelectiveEnrichment,
} from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Phase 7 — the Global Candidate State stage. Pure,
 * zero I/O — combines this scan's already-computed pulse/filter/enrichment
 * into the persisted-shape record, preserving `firstDetectedAt` from the
 * previous scan's record for the same `candidateId` (same "evolve in
 * place, one canonical record" discipline as `RadarSituation`).
 */
export function candidateIdFor(assetClass: string, symbol: string): string {
  return `global:${assetClass}:${symbol}`;
}

export function buildGlobalCandidateState(
  pulse: CheapPulseSnapshot,
  filter: CandidateFilterResult,
  enrichment: SelectiveEnrichment | null,
  evaluatedAt: string,
  previous: GlobalCandidateState | null,
): GlobalCandidateState {
  // The caller (service.ts) passes the SAME `previous.enrichment` object
  // reference verbatim when the Enrichment Freshness Gate decided to reuse
  // it rather than re-fetch — this reference-equality check is how a reused
  // enrichment inherits its ORIGINAL `enrichmentComputedAt` instead of
  // falsely appearing freshly computed this scan.
  const enrichmentReused = enrichment !== null && enrichment === previous?.enrichment;
  const enrichmentComputedAt =
    enrichment === null ? null : enrichmentReused ? previous!.enrichmentComputedAt : evaluatedAt;

  return {
    candidateId: candidateIdFor(pulse.assetClass, pulse.symbol),
    symbol: pulse.symbol,
    name: pulse.name,
    assetClass: pulse.assetClass,
    coverage: pulse.coverage,
    cheapPulse: pulse,
    filter,
    enrichment,
    enrichmentComputedAt,
    isSimulated: pulse.isSimulated,
    firstDetectedAt: previous?.firstDetectedAt ?? evaluatedAt,
    lastObservedAt: evaluatedAt,
    updatedAt: evaluatedAt,
  };
}
