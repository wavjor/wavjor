import type { CandidateFilterResult, CheapPulseSnapshot } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Phase 7 — the Candidate Filter stage. Pure, zero
 * I/O — this is exactly what makes it CHEAP to run over the whole universe
 * before the expensive Selective Enrichment stage only runs over what
 * passes here. Same movement-threshold order of magnitude as
 * `personal-intelligence/service.ts`'s `SIGNIFICANT_MOVE_THRESHOLD_PERCENT`,
 * kept as this module's own named constant (global discovery is allowed to
 * use a different threshold than personal watchlist movement without the
 * two being coupled).
 */
export const CANDIDATE_FILTER_MOVE_THRESHOLD_PERCENT = 4;

/** Hard ceiling on how many candidates proceed to Selective Enrichment per scan — bounds that stage's worst-case I/O regardless of how many symbols moved. */
export const MAX_FILTERED_CANDIDATES = 20;

export function evaluateCandidateFilter(pulse: CheapPulseSnapshot): CandidateFilterResult {
  const reasonCodes: string[] = [];

  if (pulse.isSimulated) {
    reasonCodes.push("filter:simulated-pulse-excluded");
    return { qualifies: false, reasonCodes };
  }

  if (Math.abs(pulse.changePercent) < CANDIDATE_FILTER_MOVE_THRESHOLD_PERCENT) {
    reasonCodes.push("filter:movement-below-threshold");
    return { qualifies: false, reasonCodes };
  }

  reasonCodes.push(`filter:movement=${pulse.changePercent.toFixed(1)}%`);
  return { qualifies: true, reasonCodes };
}

/**
 * Applies `evaluateCandidateFilter` to the whole cheap-pulse batch, then
 * bounds the QUALIFYING set to `MAX_FILTERED_CANDIDATES`, ranked by
 * movement magnitude — the strongest real moves get enrichment budget
 * first when more symbols qualify than the cap allows. A symbol that
 * cleared the movement threshold but lost out to the cap is explicitly
 * demoted (`filter.qualifies: false`, `"filter:cap-exceeded"`) rather than
 * left `qualifies: true` with no enrichment — the two must never disagree,
 * since `state-builder.ts` decides whether to enrich purely from
 * `filter.qualifies`.
 */
export function filterCandidates(
  pulses: CheapPulseSnapshot[],
): { pulse: CheapPulseSnapshot; filter: CandidateFilterResult }[] {
  const evaluated = pulses.map((pulse) => ({ pulse, filter: evaluateCandidateFilter(pulse) }));

  const qualifyingBySymbol = new Map(
    evaluated
      .filter((entry) => entry.filter.qualifies)
      .sort((a, b) => Math.abs(b.pulse.changePercent) - Math.abs(a.pulse.changePercent))
      .map((entry, index) => [entry.pulse.symbol, index] as const),
  );

  return evaluated.map((entry) => {
    const rank = qualifyingBySymbol.get(entry.pulse.symbol);
    if (rank === undefined || rank < MAX_FILTERED_CANDIDATES) return entry;
    return {
      pulse: entry.pulse,
      filter: {
        qualifies: false,
        reasonCodes: [...entry.filter.reasonCodes, "filter:cap-exceeded"],
      },
    };
  });
}
