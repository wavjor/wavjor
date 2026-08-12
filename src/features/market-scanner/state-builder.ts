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
  return {
    candidateId: candidateIdFor(pulse.assetClass, pulse.symbol),
    symbol: pulse.symbol,
    name: pulse.name,
    assetClass: pulse.assetClass,
    coverage: pulse.coverage,
    cheapPulse: pulse,
    filter,
    enrichment,
    isSimulated: pulse.isSimulated,
    firstDetectedAt: previous?.firstDetectedAt ?? evaluatedAt,
    lastObservedAt: evaluatedAt,
    updatedAt: evaluatedAt,
  };
}
