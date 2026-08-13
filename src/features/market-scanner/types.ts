/**
 * Market Intelligence V2 Phase 7 — Global Market Universe + Shared Scanner.
 *
 * Pipeline: MARKET UNIVERSE -> CHEAP PULSE -> CANDIDATE FILTER -> SELECTIVE
 * ENRICHMENT -> GLOBAL CANDIDATE STATE. Runs ONCE per scan, shared across
 * every user (O(global distinct symbols), never O(users x symbols)) — see
 * `service.ts`'s own doc comment. A separate, cheap, per-user Personal Fast
 * Lane (`personal-fast-lane.ts`) never runs the universe scan at all.
 *
 * FAIL CLOSED, same discipline as Radar/Personal Relevance: a symbol with
 * no real quote is dropped, never fabricated; `isSimulated` is carried
 * verbatim from `MarketQuote` and a simulated pulse can never qualify as a
 * discoverable candidate.
 */

/** Matches the phase spec's own list — indices/forex are explicitly UNAVAILABLE (see `MARKET_UNIVERSE_COVERAGE`), not silently omitted. */
export type MarketUniverseAssetClass =
  "us-stock" | "etf" | "crypto" | "commodity" | "bist" | "forex" | "indices";

/**
 * `SUPPORTED`: a real, provider-backed, unknown-symbol-capable discovery
 * list exists (`us-stock` via FMP's `/stable/most-actives`).
 * `LIMITED`: real quotes exist, but only for a fixed curated symbol set
 * (`lib/market-data.ts`'s `CURATED_POPULAR`) — never a full-market scan.
 * `UNAVAILABLE`: no provider-backed universe list exists in this app today
 * — never faked by returning an empty-but-unlabeled list.
 */
export type MarketUniverseCoverage = "SUPPORTED" | "LIMITED" | "UNAVAILABLE";

export const MARKET_UNIVERSE_COVERAGE: Record<MarketUniverseAssetClass, MarketUniverseCoverage> = {
  "us-stock": "SUPPORTED",
  etf: "LIMITED",
  crypto: "LIMITED",
  commodity: "LIMITED",
  bist: "LIMITED",
  forex: "UNAVAILABLE",
  indices: "UNAVAILABLE",
};

export type MarketUniverseCandidate = {
  symbol: string;
  name: string;
  assetClass: MarketUniverseAssetClass;
  coverage: MarketUniverseCoverage;
};

/** The cheap, quote-only snapshot every universe candidate gets — one batched `getQuotes()` call, no historical fetch. */
export type CheapPulseSnapshot = {
  symbol: string;
  name: string;
  assetClass: MarketUniverseAssetClass;
  coverage: MarketUniverseCoverage;
  price: number;
  changePercent: number;
  currency: "USD" | "TRY";
  /** Verbatim from `MarketQuote.isSimulated` — never re-derived. */
  isSimulated: boolean;
  observedAt: string;
};

export type CandidateFilterResult = {
  qualifies: boolean;
  reasonCodes: string[];
};

/** `null` when the candidate was never selected for enrichment (didn't pass the filter) — distinct from `momentumPercent: null` (selected, but insufficient real history). */
export type SelectiveEnrichment = {
  momentumPercent: number | null;
  momentumWindowTradingDays: number;
  reasonCodes: string[];
};

export type GlobalCandidateState = {
  /** `global:<assetClass>:<symbol>` — deterministic, stable across rescans (same "evolves in place" discipline as `RadarSituation.radarSituationId`). */
  candidateId: string;
  symbol: string;
  name: string;
  assetClass: MarketUniverseAssetClass;
  coverage: MarketUniverseCoverage;
  cheapPulse: CheapPulseSnapshot;
  filter: CandidateFilterResult;
  /** `null` when the candidate didn't qualify for selective enrichment this scan. */
  enrichment: SelectiveEnrichment | null;
  /**
   * When `enrichment` was last actually (re)computed via a real
   * historical-price fetch — distinct from `updatedAt`, which advances on
   * every scan regardless of whether enrichment itself was recomputed or
   * carried over unchanged (see `enrichment-freshness.ts`'s ~60-minute
   * gate). `null` iff `enrichment` is `null`.
   */
  enrichmentComputedAt: string | null;
  isSimulated: boolean;
  firstDetectedAt: string;
  lastObservedAt: string;
  updatedAt: string;
};

export type MarketScanResult = {
  candidates: GlobalCandidateState[];
  universeSize: number;
  filteredCount: number;
  /** Candidates carrying non-null enrichment this scan — freshly computed OR reused from a still-fresh previous scan. */
  enrichedCount: number;
  /** Real historical-price fetches actually performed this scan (bounded, observable cost) — always `<= enrichedCount`, and `< enrichedCount` whenever the freshness gate skipped a re-fetch. */
  enrichmentComputedCount: number;
  evaluatedAt: string;
  /** False when previous state could not be loaded or writes failed — evaluation still ran, nothing was written. */
  persisted: boolean;
  warnings: string[];
};
