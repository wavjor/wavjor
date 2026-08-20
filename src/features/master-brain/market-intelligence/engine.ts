import { assertNoPersonalFields } from "@/features/master-brain/global/global-guard";
import type { MarketState } from "@/features/master-brain/global/types";
import type {
  CanonicalEvidence,
  EvidenceReliabilityBand,
} from "@/features/master-brain/evidence/types";
import type {
  CanonicalReliability,
  ReliabilityDegradationReason,
} from "@/features/master-brain/reliability/types";
import {
  computeTrendStructure,
  computeVolatilityRegime,
} from "@/features/master-brain/market-intelligence/trend-volatility";
import {
  computeBreadth,
  computeSectorRotation,
  type SectorHistoryInput,
} from "@/features/master-brain/market-intelligence/sector-breadth";
import {
  computeLiquidityParticipation,
  computeRiskAppetite,
} from "@/features/master-brain/market-intelligence/risk-liquidity";
import {
  computeMemory,
  computeRegime,
  computeRegimeTransition,
  resolveMarketRegimeLabel,
} from "@/features/master-brain/market-intelligence/regime";
import { detectAnomalies } from "@/features/master-brain/market-intelligence/anomalies";
import { buildCounterfactual } from "@/features/master-brain/market-intelligence/counterfactual";
import { computeMarketStateHash } from "@/features/master-brain/market-intelligence/market-state-hash";
import type { AssetChartPoint } from "@/lib/market-data";

/**
 * Master Brain Phase 4 — `buildMarketState()`, the ONE place a full
 * `MarketState` is computed (§4.16). Mirrors `signal-engine-adapter.ts`'s
 * top-level discipline exactly: pure, zero I/O (every input is already-
 * fetched real data — `AssetChartPoint[]`, matching `market-regime/
 * live.ts`'s own adapter boundary), and validates BOTH ends of its own
 * boundary with `assertNoPersonalFields()` (§4.2) — once on the raw input
 * before touching it, once on the fully-constructed state before
 * returning it, so a personal field threaded in by a future caller, or
 * accidentally reintroduced by a future edit to this file, is a thrown
 * error in tests/dev, never a silent leak.
 *
 * `marketId` is a fixed singleton key (`"GLOBAL"`) — Market Intelligence
 * is computed once for shared market truth, never per user (§4.2).
 */
export const GLOBAL_MARKET_ID = "GLOBAL";
export const MARKET_STATE_SCHEMA_VERSION = 1;
export const MARKET_STATE_ENGINE_NAME = "master-brain.market-intelligence.engine";
export const MARKET_STATE_ENGINE_VERSION = 1;

export type MarketIntelligenceEngineInput = {
  now: string;
  /** e.g. `"SPX"` — same real index this app already resolves via `lib/market-data.ts`'s `MAJOR_INDICES` (see `market-regime/service.ts`'s `DEFAULT_REGIME_INDEX_SYMBOL`). */
  indexSymbol: string;
  /** Already-fetched real index closes (e.g. via `getHistoricalPricesForIndex()`) — this engine never fetches itself (§4.17). */
  indexCloses: AssetChartPoint[];
  /** Already-fetched real sector-ETF closes, one entry per covered `SECTOR_BENCHMARK_CATALOG` sector this run has data for — missing sectors simply produce fewer covered entries, never a fabricated one. */
  sectorHistories: SectorHistoryInput[];
  /** The previous evaluation's `MarketState`, for regime persistence/transition/memory/anomaly-tracking/rotation-detection — `null` on the very first-ever evaluation. */
  previous: MarketState | null;
};

type ReliabilityBandName = "HIGH" | "MODERATE" | "LOW" | "UNRELIABLE";

function resolveReliability(params: {
  trendInsufficient: boolean;
  sectorCoverageRatio: number;
  liquidityInsufficient: boolean;
  breadthDiverges: boolean;
  anomalyCount: number;
}): CanonicalReliability {
  const degradedBy: ReliabilityDegradationReason[] = [];
  if (params.sectorCoverageRatio < 1) degradedBy.push("PARTIAL_PROVIDER_AVAILABILITY");
  if (params.liquidityInsufficient) degradedBy.push("MISSING_INPUT");
  if (params.breadthDiverges || params.anomalyCount > 0) degradedBy.push("CONFLICTING_EVIDENCE");

  let band: ReliabilityBandName;
  if (params.trendInsufficient) band = "UNRELIABLE";
  else if (degradedBy.length >= 3) band = "LOW";
  else if (degradedBy.length >= 1) band = "MODERATE";
  else band = "HIGH";

  return { band, degradedBy };
}

function toEvidenceReliability(band: ReliabilityBandName): EvidenceReliabilityBand {
  // Identical 4-value scale by construction (`evidence/types.ts`'s own doc
  // comment) — a direct, lossless reuse, never a re-derivation.
  return band as EvidenceReliabilityBand;
}

function buildEvidence(params: {
  now: string;
  trendDirection: string;
  volatilityBand: string;
  breadthState: string;
  reliabilityBand: ReliabilityBandName;
}): CanonicalEvidence[] {
  const reliability = toEvidenceReliability(params.reliabilityBand);
  const entries: {
    id: string;
    category: CanonicalEvidence["semanticCategory"];
    family: CanonicalEvidence["informationFamily"];
    summary: string;
  }[] = [
    {
      id: "trend",
      category: "PRICE_MOMENTUM",
      family: "MOMENTUM",
      summary: `medium-term trend: ${params.trendDirection}`,
    },
    {
      id: "volatility",
      category: "VOLATILITY",
      family: "VOLATILITY",
      summary: `volatility band: ${params.volatilityBand}`,
    },
    {
      id: "breadth",
      category: "MARKET_REGIME",
      family: "MARKET_SECTOR",
      summary: `breadth: ${params.breadthState}`,
    },
  ];
  return entries.map((entry) => ({
    evidenceId: `market-state:${entry.id}:${params.now}`,
    sourceRef: "market-intelligence/engine.ts",
    semanticCategory: entry.category,
    informationFamily: entry.family,
    provenanceClass: "MARKET",
    dedupGroupId: null,
    relationship: "NEUTRAL",
    reliability,
    effectiveAt: null,
    observedAt: params.now,
    isEvidentiary: true,
  }));
}

export function buildMarketState(rawInput: MarketIntelligenceEngineInput): MarketState {
  const input = assertNoPersonalFields(rawInput);

  const trendStructure = computeTrendStructure(input.indexCloses);
  const volatilityRegime = computeVolatilityRegime(input.indexCloses);

  const sectorRotation = computeSectorRotation(
    input.sectorHistories,
    input.indexCloses,
    input.previous?.sectorRotation ?? null,
  );
  const breadth = computeBreadth(
    sectorRotation,
    trendStructure.mediumTerm.direction,
    input.previous?.breadth ?? null,
  );
  const riskAppetite = computeRiskAppetite(
    trendStructure,
    volatilityRegime,
    breadth,
    sectorRotation,
  );
  const liquidityParticipation = computeLiquidityParticipation();

  const sectorCoverageRatio =
    sectorRotation.sectors.length === 0
      ? 0
      : sectorRotation.sectors.filter((s) => s.relativeReturnPercent !== null).length /
        sectorRotation.sectors.length;

  const label = resolveMarketRegimeLabel(riskAppetite, breadth, trendStructure);
  const counterfactual = buildCounterfactual(
    label,
    breadth,
    volatilityRegime,
    trendStructure,
    sectorRotation,
  );

  const reliability = resolveReliability({
    trendInsufficient: trendStructure.alignment === "INSUFFICIENT_DATA",
    sectorCoverageRatio,
    liquidityInsufficient: liquidityParticipation.state === "INSUFFICIENT_DATA",
    breadthDiverges: breadth.divergesFromIndex,
    anomalyCount: input.previous ? input.previous.anomalies.length : 0,
  });

  const previousRegimeSlice = input.previous
    ? {
        regime: input.previous.regime,
        memory: { transitionCount: input.previous.memory.transitionCount },
      }
    : null;

  const regimeReasons = [
    `label:${label.toLowerCase()}`,
    ...trendStructure.reasons,
    ...volatilityRegime.reasons,
    ...breadth.reasons,
    ...riskAppetite.reasons,
  ];
  const regime = computeRegime(
    label,
    reliability.band,
    regimeReasons,
    previousRegimeSlice,
    input.now,
  );
  const regimeTransition = computeRegimeTransition(
    label,
    regimeReasons,
    previousRegimeSlice,
    input.now,
  );

  const memory = computeMemory(
    label,
    input.previous
      ? {
          regime: input.previous.regime,
          memory: { transitionCount: input.previous.memory.transitionCount },
          breadth: { state: input.previous.breadth.state },
          volatilityBand: input.previous.volatilityRegime.band,
          riskAppetiteState: input.previous.riskAppetite.state,
        }
      : null,
  );

  const anomalies = detectAnomalies(
    trendStructure,
    breadth,
    volatilityRegime,
    sectorRotation,
    label,
    reliability.band,
    input.previous?.anomalies ?? [],
    input.now,
  );

  const latestObservationDate =
    [...input.indexCloses].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0]?.date ?? null;
  const ageMinutes = latestObservationDate
    ? Math.max(0, Math.round((Date.parse(input.now) - Date.parse(latestObservationDate)) / 60000))
    : null;

  const provenance = input.indexCloses.length > 0 ? "LIVE" : "FALLBACK";

  const state: MarketState = {
    marketId: GLOBAL_MARKET_ID,
    indexSymbol: input.indexSymbol,
    trendStructure,
    breadth,
    volatilityRegime,
    riskAppetite,
    liquidityParticipation,
    sectorRotation,
    regime,
    regimeTransition,
    anomalies,
    counterfactual,
    memory,
    evidence: buildEvidence({
      now: input.now,
      trendDirection: trendStructure.mediumTerm.direction,
      volatilityBand: volatilityRegime.band,
      breadthState: breadth.state,
      reliabilityBand: reliability.band,
    }),
    provenance,
    stateHash: "", // filled in below, once every other field is final
    freshness: {
      evaluatedAt: input.now,
      latestObservationAt: latestObservationDate,
      ageMinutes,
      expectedCadenceMinutes: null,
      state:
        latestObservationDate === null
          ? "UNKNOWN"
          : ageMinutes !== null && ageMinutes > 24 * 60
            ? "STALE"
            : "FRESH",
      dataAvailability:
        input.indexCloses.length === 0
          ? "UNAVAILABLE"
          : sectorCoverageRatio < 1
            ? "PARTIAL"
            : "AVAILABLE",
      reasons:
        sectorCoverageRatio < 1
          ? [`sector-coverage:${Math.round(sectorCoverageRatio * 100)}%`]
          : [],
    },
    reliability,
    point: { effectiveAt: latestObservationDate, ingestedAt: input.now, evaluatedAt: input.now },
    version: {
      schemaVersion: MARKET_STATE_SCHEMA_VERSION,
      engine: MARKET_STATE_ENGINE_NAME,
      engineVersion: MARKET_STATE_ENGINE_VERSION,
      evaluatedAt: input.now,
      sourceStateIds: [],
      supersedesStateId: null,
    },
  };

  state.stateHash = computeMarketStateHash(state);

  return assertNoPersonalFields(state);
}
