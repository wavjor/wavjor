import "server-only";
import { getCheapPulse } from "@/features/market-scanner/cheap-pulse";
import { filterCandidates } from "@/features/market-scanner/candidate-filter";
import { enrichCandidates } from "@/features/market-scanner/enrichment";
import { isEnrichmentStillFresh } from "@/features/market-scanner/enrichment-freshness";
import type { MarketScannerRepository } from "@/features/market-scanner/in-memory-repository";
import { getMarketScannerRepository } from "@/features/market-scanner/persistence";
import { buildGlobalCandidateState, candidateIdFor } from "@/features/market-scanner/state-builder";
import type {
  CheapPulseSnapshot,
  GlobalCandidateState,
  MarketScanResult,
  MarketUniverseCandidate,
  SelectiveEnrichment,
} from "@/features/market-scanner/types";
import { getMarketUniverseCandidates } from "@/features/market-scanner/universe";

/**
 * Market Intelligence V2 Phase 7 — the Global Lane's server-only production
 * entry point, and the ONLY transport-facing surface for the Shared
 * Scanner: everything under it is pure domain logic with zero React/
 * Next.js/route/scheduler dependency, so background workers, an
 * authenticated HTTP API, and tests all consume the exact same typed
 * pipeline.
 *
 * ONE run of this function serves EVERY user — O(global distinct symbols),
 * never O(users x symbols). It takes NO userId and NO personal
 * holdings/watchlist input at all; personalizing a `GlobalCandidateState`
 * into something like `BROADER_OPPORTUNITY` is a LATER phase's job,
 * applied on top of this already-shared computation (`personal-relevance`,
 * a future Phase 8/11 integration) — this function stays exactly as
 * generic and cacheable as `radar-engine/service.ts` stays free of provider
 * calls.
 *
 * No production surface calls this yet (same staging as radar-engine).
 */

const EMPTY_ENRICHMENT_MAP = new Map<string, SelectiveEnrichment>();

export type RunMarketScannerParams = {
  /** Explicit evaluation clock for determinism/testing; defaults to now — the ONLY wall-clock read in this feature, at this outermost boundary. */
  evaluatedAt?: string;
  /** Injectable for tests; defaults to the Supabase-backed repository. */
  repository?: MarketScannerRepository;
  /** Injectable data-source overrides for tests — production always uses the real `universe.ts`/`cheap-pulse.ts`/`enrichment.ts` I/O wrappers. */
  fetchUniverse?: () => Promise<MarketUniverseCandidate[]>;
  fetchCheapPulse?: (
    candidates: MarketUniverseCandidate[],
    evaluatedAt: string,
  ) => Promise<CheapPulseSnapshot[]>;
  fetchEnrichment?: (pulses: CheapPulseSnapshot[]) => Promise<Map<string, SelectiveEnrichment>>;
};

export async function runMarketScanner(
  params: RunMarketScannerParams = {},
): Promise<MarketScanResult> {
  const evaluatedAt = params.evaluatedAt ?? new Date().toISOString();
  const warnings: string[] = [];

  const fetchUniverse = params.fetchUniverse ?? getMarketUniverseCandidates;
  const fetchCheapPulse = params.fetchCheapPulse ?? getCheapPulse;
  const fetchEnrichment = params.fetchEnrichment ?? enrichCandidates;

  // Stage 1: Market Universe.
  const universe = await fetchUniverse();

  // Stage 2: Cheap Pulse — one batched quote call for the whole universe.
  const pulses = await fetchCheapPulse(universe, evaluatedAt);

  // Stage 3: Candidate Filter — cheap, zero-I/O, bounds what proceeds.
  const filtered = filterCandidates(pulses);

  // Stage 4: load previous candidate state — moved ahead of Selective
  // Enrichment (rather than its historical position after it) because the
  // Enrichment Freshness Gate below needs it to decide what to re-fetch.
  // Same fail-closed degrade discipline as `radar-engine/service.ts`: a
  // broken store evaluates statelessly (never skips real enrichment based
  // on state it couldn't actually load) rather than fabricating "everything
  // is new" OR wrongly trusting stale data it can't verify.
  let repository: MarketScannerRepository | null = params.repository ?? null;
  let previousByCandidateId = new Map<string, GlobalCandidateState>();
  let previousStateLoaded = false;
  try {
    repository = repository ?? (await getMarketScannerRepository());
    const previous = await repository.listCandidates();
    previousByCandidateId = new Map(
      previous.map((candidate) => [candidate.candidateId, candidate]),
    );
    previousStateLoaded = true;
  } catch (error) {
    console.error(
      "[market-scanner/service] loading previous candidate state failed — evaluating statelessly, nothing will be persisted",
      error,
    );
    warnings.push("previous-state-unavailable");
  }

  // Stage 5: Selective Enrichment — expensive, runs ONLY over the
  // filter-selected, capped subset, further bounded by the Enrichment
  // Freshness Gate (enrichment-freshness.ts): a symbol re-enriched within
  // the last ~60 minutes with no meaningful reacceleration is skipped and
  // its previous enrichment reused verbatim, rather than re-fetching
  // historical prices every ~20-minute scan for no new information.
  const toEnrich = filtered
    .filter((entry) => entry.filter.qualifies)
    .filter((entry) => {
      const candidateId = candidateIdFor(entry.pulse.assetClass, entry.pulse.symbol);
      const previous = previousByCandidateId.get(candidateId) ?? null;
      return !isEnrichmentStillFresh(entry.pulse, previous, evaluatedAt);
    })
    .map((entry) => entry.pulse);
  const freshlyEnrichedBySymbol =
    toEnrich.length > 0 ? await fetchEnrichment(toEnrich) : EMPTY_ENRICHMENT_MAP;

  // Stage 6: Global Candidate State — build this run's records, persist.
  const candidates: GlobalCandidateState[] = filtered.map((entry) => {
    const candidateId = candidateIdFor(entry.pulse.assetClass, entry.pulse.symbol);
    const previous = previousByCandidateId.get(candidateId) ?? null;
    const enrichment = !entry.filter.qualifies
      ? null
      : (freshlyEnrichedBySymbol.get(entry.pulse.symbol) ?? previous?.enrichment ?? null);
    return buildGlobalCandidateState(entry.pulse, entry.filter, enrichment, evaluatedAt, previous);
  });

  let persisted = false;
  if (previousStateLoaded && repository) {
    try {
      for (const candidate of candidates) {
        await repository.saveCandidate(candidate);
      }
      persisted = true;
    } catch (error) {
      console.error(
        "[market-scanner/service] persisting candidate state failed — returning in-memory result only",
        error,
      );
      warnings.push("persistence-failed");
    }
  }

  return {
    candidates,
    universeSize: universe.length,
    filteredCount: candidates.filter((candidate) => candidate.filter.qualifies).length,
    enrichedCount: candidates.filter((candidate) => candidate.enrichment !== null).length,
    enrichmentComputedCount: toEnrich.length,
    evaluatedAt,
    persisted,
    warnings,
  };
}
