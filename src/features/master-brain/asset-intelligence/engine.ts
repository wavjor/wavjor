import { assertNoPersonalFields } from "@/features/master-brain/global/global-guard";
import type { AssetState, MarketState } from "@/features/master-brain/global/types";
import type {
  CanonicalEvidence,
  EvidenceReliabilityBand,
} from "@/features/master-brain/evidence/types";
import type {
  CanonicalReliability,
  ReliabilityDegradationReason,
} from "@/features/master-brain/reliability/types";
import {
  computeTrendDNA,
  computePriceStructure,
} from "@/features/master-brain/asset-intelligence/trend-price";
import {
  computeMomentumQuality,
  computeVolatilityProfile,
} from "@/features/master-brain/asset-intelligence/momentum-volatility";
import {
  computeRelativeStrength,
  computeSectorThemeAlignment,
} from "@/features/master-brain/asset-intelligence/relative-strength-sector";
import {
  computeCatalystState,
  computeFundamentalThesis,
} from "@/features/master-brain/asset-intelligence/fundamental-catalyst";
import { classifySetupArchetype } from "@/features/master-brain/asset-intelligence/archetype";
import { computeAssetConflicts } from "@/features/master-brain/asset-intelligence/conflicts";
import { buildAssetCounterfactual } from "@/features/master-brain/asset-intelligence/counterfactual";
import { computeAssetMemory } from "@/features/master-brain/asset-intelligence/memory";
import { computeAssetStateHash } from "@/features/master-brain/asset-intelligence/asset-state-hash";
import { resolveCategory, type AssetChartPoint } from "@/lib/market-data";
import type { CompanyFundamentals } from "@/lib/market-data";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import type { VolumeIntelligence } from "@/features/master-brain/asset-intelligence/types";

/**
 * Master Brain Phase 5 — `buildAssetState()`, the ONE place a full
 * `AssetState` is computed (§5.18). Mirrors `market-intelligence/
 * engine.ts`'s exact discipline: pure, zero I/O (every input is
 * already-fetched real data — `AssetChartPoint[]`/`CompanyFundamentals`/
 * `FinancialEvent[]`, §5.20), and validates both ends of the global-only
 * boundary with `assertNoPersonalFields()` (§5.2) — the raw input before
 * touching it, the fully-constructed state before returning it.
 *
 * `symbol` is the state's key — AssetState is computed once per symbol
 * globally, never per user (§5.21).
 */
export const ASSET_STATE_SCHEMA_VERSION = 1;
export const ASSET_INTELLIGENCE_ENGINE_NAME = "master-brain.asset-intelligence.engine";
export const ASSET_INTELLIGENCE_ENGINE_VERSION = 1;

/** Always `INSUFFICIENT_DATA` — no historical volume series exists anywhere in this app (confirmed cross-engine constraint, identical to `MarketState.liquidityParticipation`'s own honest degradation in `risk-liquidity.ts`). A dedicated function, not an inline literal, so a future provider upgrade has exactly one place to change. */
function computeVolumeIntelligence(): VolumeIntelligence {
  return {
    state: "INSUFFICIENT_DATA",
    reasons: ["no-historical-volume-series-available-in-this-app"],
  };
}

export type AssetIntelligenceEngineInput = {
  now: string;
  symbol: string;
  /** Already-fetched real closes for this symbol (e.g. via `getHistoricalPricesForSymbol()`) — this engine never fetches itself (§5.20). */
  assetCloses: AssetChartPoint[];
  /** e.g. `"SPX"` — same real broad-market index `MarketState.indexSymbol` is grounded in. */
  indexSymbol: string;
  marketBenchmarkCloses: AssetChartPoint[];
  /** Already-fetched real sector-ETF closes for this asset's resolved sector, when known — `null` when the sector is unknown or its benchmark wasn't fetched this run. */
  sectorBenchmarkCloses: AssetChartPoint[] | null;
  /** The canonical, already-computed `MarketState` this run — `null`/stale/unreliable is explicit, honest input (§5.26), never assumed healthy. */
  marketState: MarketState | null;
  fundamentals: CompanyFundamentals | null;
  /** Every `FinancialEvent` already built this run, filtered internally to those affecting `symbol` — this engine never builds events itself. */
  financialEvents: FinancialEvent[];
  /** The previous evaluation's `AssetState`, for persistence/memory/materiality — `null` on the very first-ever evaluation. */
  previous: AssetState | null;
};

function resolveReliability(params: {
  trendInsufficient: boolean;
  volumeInsufficient: boolean;
  marketStateMissing: boolean;
  marketStateStale: boolean;
  marketStateUnreliable: boolean;
  fundamentalsMissing: boolean;
  conflictCount: number;
}): CanonicalReliability {
  const degradedBy: ReliabilityDegradationReason[] = [];
  if (params.volumeInsufficient) degradedBy.push("MISSING_INPUT");
  if (params.marketStateMissing) degradedBy.push("MISSING_INPUT");
  if (params.fundamentalsMissing) degradedBy.push("MISSING_INPUT");
  if (params.marketStateStale) degradedBy.push("STALE_INPUT");
  if (params.marketStateUnreliable) degradedBy.push("PARTIAL_PROVIDER_AVAILABILITY");
  if (params.conflictCount > 0) degradedBy.push("CONFLICTING_EVIDENCE");

  let band: CanonicalReliability["band"];
  if (params.trendInsufficient) band = "UNRELIABLE";
  else if (degradedBy.length >= 3) band = "LOW";
  else band = "MODERATE"; // volumeInsufficient is always true (§5.7) — HIGH is never attainable, mirroring MarketState.

  return { band, degradedBy };
}

function toEvidenceReliability(band: CanonicalReliability["band"]): EvidenceReliabilityBand {
  return band as EvidenceReliabilityBand;
}

function buildEvidence(params: {
  now: string;
  symbol: string;
  trendDirection: string;
  structuralEvent: string;
  momentumState: string;
  volatilityBand: string;
  relativeStrengthState: string;
  sectorFit: string;
  fundamentalHealth: string;
  catalystCount: number;
  reliabilityBand: CanonicalReliability["band"];
}): CanonicalEvidence[] {
  const reliability = toEvidenceReliability(params.reliabilityBand);
  const entries: {
    id: string;
    category: CanonicalEvidence["semanticCategory"];
    family: CanonicalEvidence["informationFamily"];
    provenanceClass: CanonicalEvidence["provenanceClass"];
    summary: string;
  }[] = [
    {
      id: "trend",
      category: "PRICE_MOMENTUM",
      family: "MOMENTUM",
      provenanceClass: "MARKET",
      summary: `medium-term trend: ${params.trendDirection}`,
    },
    {
      id: "structure",
      category: "PRICE_MOMENTUM",
      family: "PRICE_STRUCTURE",
      provenanceClass: "MARKET",
      summary: `structural event: ${params.structuralEvent}`,
    },
    {
      id: "momentum",
      category: "PRICE_MOMENTUM",
      family: "MOMENTUM",
      provenanceClass: "MARKET",
      summary: `momentum state: ${params.momentumState}`,
    },
    {
      id: "volatility",
      category: "VOLATILITY",
      family: "VOLATILITY",
      provenanceClass: "MARKET",
      summary: `volatility band: ${params.volatilityBand}`,
    },
    {
      id: "relative-strength",
      category: "RELATIVE_STRENGTH",
      family: "RELATIVE_STRENGTH",
      provenanceClass: "MARKET",
      summary: `relative strength vs market: ${params.relativeStrengthState}`,
    },
    {
      id: "sector",
      category: "SECTOR_PEER",
      family: "MARKET_SECTOR",
      provenanceClass: "SECTOR",
      summary: `sector fit: ${params.sectorFit}`,
    },
    {
      id: "fundamental",
      category: "FUNDAMENTAL",
      family: "FUNDAMENTALS",
      provenanceClass: "COMPANY",
      summary: `fundamental health: ${params.fundamentalHealth}`,
    },
    {
      id: "catalysts",
      category: "NEWS_CATALYST",
      family: "CATALYSTS",
      provenanceClass: "EVENT",
      summary: `catalyst count: ${params.catalystCount}`,
    },
  ];
  return entries.map((entry) => ({
    evidenceId: `asset-state:${params.symbol}:${entry.id}:${params.now}`,
    sourceRef: "asset-intelligence/engine.ts",
    semanticCategory: entry.category,
    informationFamily: entry.family,
    provenanceClass: entry.provenanceClass,
    dedupGroupId: null,
    relationship: "NEUTRAL",
    reliability,
    effectiveAt: null,
    observedAt: params.now,
    isEvidentiary: true,
  }));
}

export function buildAssetState(rawInput: AssetIntelligenceEngineInput): AssetState {
  const input = assertNoPersonalFields(rawInput);

  const assetClass = resolveCategory(input.symbol);
  const trendDNA = computeTrendDNA(
    input.assetCloses,
    input.previous?.trendDNA.alignment ?? null,
    input.previous?.trendDNA.persistenceTicks ?? 0,
  );
  const priceStructure = computePriceStructure(
    input.assetCloses,
    trendDNA.mediumTerm.direction === "FLAT",
  );
  const momentumQuality = computeMomentumQuality(
    input.assetCloses,
    trendDNA.shortTerm.direction,
    trendDNA.acceleration,
    input.previous?.momentumQuality.direction ?? null,
    input.previous?.momentumQuality.persistenceTicks ?? 0,
  );
  const volumeIntelligence = computeVolumeIntelligence();
  const volatilityProfile = computeVolatilityProfile(input.assetCloses);

  const relativeStrength = computeRelativeStrength(
    input.assetCloses,
    input.marketBenchmarkCloses,
    input.sectorBenchmarkCloses,
    input.previous?.relativeStrength ?? null,
  );

  const sector = input.fundamentals?.sector ?? null;
  const sectorRotationEntry =
    sector && input.marketState
      ? (input.marketState.sectorRotation.sectors.find((s) => s.sector === sector) ?? null)
      : null;
  const sectorThemeAlignment = computeSectorThemeAlignment(
    sector,
    sectorRotationEntry?.label ?? null,
    relativeStrength.vsMarket.state,
  );

  const fundamentalThesis = computeFundamentalThesis(
    input.fundamentals,
    input.previous?.fundamentalThesis.observations ?? null,
    trendDNA.mediumTerm.direction,
  );

  const catalysts = computeCatalystState(input.symbol, input.financialEvents);

  const marketStateMissing = input.marketState === null;
  const marketStateStale = input.marketState?.freshness.state === "STALE";
  const marketStateUnreliable =
    input.marketState?.reliability.band === "LOW" ||
    input.marketState?.reliability.band === "UNRELIABLE";
  const fundamentalsMissing = input.fundamentals === null;
  const trendInsufficient = trendDNA.alignment === "INSUFFICIENT_DATA";

  const preliminaryReliability = resolveReliability({
    trendInsufficient,
    volumeInsufficient: true,
    marketStateMissing,
    marketStateStale,
    marketStateUnreliable,
    fundamentalsMissing,
    conflictCount: 0,
  });

  const setupArchetype = classifySetupArchetype(
    trendDNA,
    priceStructure,
    momentumQuality,
    relativeStrength,
  );

  const conflicts = computeAssetConflicts(
    {
      trendDNA,
      priceStructure,
      momentumQuality,
      fundamentalThesis,
      sectorThemeAlignment,
      setupArchetype,
      reliability: preliminaryReliability,
    },
    input.previous?.conflicts ?? [],
    input.now,
  );

  const reliability = resolveReliability({
    trendInsufficient,
    volumeInsufficient: true,
    marketStateMissing,
    marketStateStale,
    marketStateUnreliable,
    fundamentalsMissing,
    conflictCount: conflicts.length,
  });

  const counterfactual = buildAssetCounterfactual(
    setupArchetype.label,
    trendDNA,
    priceStructure,
    relativeStrength,
    sectorThemeAlignment,
    fundamentalThesis,
    catalysts,
  );

  const memory = computeAssetMemory(input.previous, setupArchetype.label);

  const latestObservationDate =
    [...input.assetCloses].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0]?.date ?? null;
  const ageMinutes = latestObservationDate
    ? Math.max(0, Math.round((Date.parse(input.now) - Date.parse(latestObservationDate)) / 60000))
    : null;

  const provenance = input.assetCloses.length > 0 ? "LIVE" : "FALLBACK";
  const dataAvailability =
    input.assetCloses.length === 0
      ? "UNAVAILABLE"
      : marketStateMissing || fundamentalsMissing || !input.sectorBenchmarkCloses
        ? "PARTIAL"
        : "AVAILABLE";
  const freshnessReasons: string[] = [];
  if (marketStateMissing) freshnessReasons.push("market-state-unavailable");
  if (fundamentalsMissing) freshnessReasons.push("fundamentals-unavailable");
  if (!input.sectorBenchmarkCloses) freshnessReasons.push("sector-benchmark-unavailable");

  const state: AssetState = {
    symbol: input.symbol,
    identity: { symbol: input.symbol, assetClass, marketContextIndexSymbol: input.indexSymbol },
    trendDNA,
    priceStructure,
    momentumQuality,
    volumeIntelligence,
    volatilityProfile,
    relativeStrength,
    sectorThemeAlignment,
    fundamentalThesis,
    catalysts,
    setupArchetype,
    conflicts,
    counterfactual,
    memory,
    evidence: buildEvidence({
      now: input.now,
      symbol: input.symbol,
      trendDirection: trendDNA.mediumTerm.direction,
      structuralEvent: priceStructure.structuralEvent,
      momentumState: momentumQuality.state,
      volatilityBand: volatilityProfile.band,
      relativeStrengthState: relativeStrength.vsMarket.state,
      sectorFit: sectorThemeAlignment.fit,
      fundamentalHealth: fundamentalThesis.health,
      catalystCount: catalysts.catalysts.length,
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
      dataAvailability,
      reasons: freshnessReasons,
    },
    reliability,
    point: { effectiveAt: latestObservationDate, ingestedAt: input.now, evaluatedAt: input.now },
    version: {
      schemaVersion: ASSET_STATE_SCHEMA_VERSION,
      engine: ASSET_INTELLIGENCE_ENGINE_NAME,
      engineVersion: ASSET_INTELLIGENCE_ENGINE_VERSION,
      evaluatedAt: input.now,
      sourceStateIds: input.marketState ? [`market-state:${input.marketState.marketId}`] : [],
      supersedesStateId: null,
    },
  };

  state.stateHash = computeAssetStateHash(state);

  return assertNoPersonalFields(state);
}
