import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Final Bridge Phase — WHO gets a Radar situation
 * materialized from a global discovery. Deliberately selective (Phase G/W
 * of the bridge spec): materializing every qualifying candidate for every
 * user would be O(candidates x users) DB amplification. Two bounded,
 * deterministic eligibility paths, unioned:
 *
 * 1. GLOBALLY EXCEPTIONAL — the top `MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES`
 *    qualifying candidates by real movement magnitude, computed ONCE and
 *    identical for every user this run (no per-user cost at all beyond the
 *    fixed cap).
 * 2. PERSONALLY RELEVANT — any qualifying candidate whose symbol the
 *    calling user already holds or watches (bounded by that user's own,
 *    inherently small, tracked-symbol count — never a scan over other
 *    users' data).
 *
 * A merely-WATCHING (i.e. non-qualifying) candidate is never materialized
 * for anyone under either path — Discovery Feed (Phase 8) remains the
 * place to browse those; Radar is reserved for situations worth active,
 * ongoing, persisted monitoring (Phase M of the bridge spec).
 */
export const MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES = 10;

function isMaterializable(candidate: GlobalCandidateState): boolean {
  return !candidate.isSimulated && candidate.filter.qualifies && candidate.enrichment !== null;
}

/** The SAME set for every user this run — computed once by the caller and reused, never recomputed per user. */
export function selectGloballyEligibleDiscoveryCandidates(
  candidates: GlobalCandidateState[],
): GlobalCandidateState[] {
  return candidates
    .filter(isMaterializable)
    .sort((a, b) => Math.abs(b.cheapPulse.changePercent) - Math.abs(a.cheapPulse.changePercent))
    .slice(0, MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES);
}

/**
 * The per-user eligible set: the shared globally-exceptional set, unioned
 * with any qualifying candidate that matches this user's own holdings/
 * watchlist symbols (deduplicated by symbol — a symbol that's both
 * globally exceptional AND personally held appears once).
 */
export function selectDiscoveryCandidatesForUser(
  candidates: GlobalCandidateState[],
  holdingsSymbols: string[],
  watchlistSymbols: string[],
): GlobalCandidateState[] {
  const personalSymbols = new Set(
    [...holdingsSymbols, ...watchlistSymbols].map((symbol) => symbol.toUpperCase()),
  );

  const globallyEligible = selectGloballyEligibleDiscoveryCandidates(candidates);
  const personallyRelevant = candidates.filter(
    (candidate) =>
      isMaterializable(candidate) && personalSymbols.has(candidate.symbol.toUpperCase()),
  );

  const bySymbol = new Map<string, GlobalCandidateState>();
  for (const candidate of [...globallyEligible, ...personallyRelevant]) {
    bySymbol.set(candidate.symbol.toUpperCase(), candidate);
  }
  return Array.from(bySymbol.values());
}
