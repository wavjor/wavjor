import { directionsOppose } from "@/features/intelligence-fusion/conflicts";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { FinancialEvent, FinancialEventDirection } from "@/features/event-intelligence/types";
import {
  MOMENTUM_WINDOWS,
  type MarketFact,
  type MarketFactWindow,
} from "@/features/market-intelligence/types";
import type { SectorFact } from "@/features/sector-intelligence/types";
import type { FusedEvidence, FusedSituation } from "@/features/intelligence-fusion/types";
import {
  driverTypeForEvent,
  isCatalystLikeDriverType,
} from "@/features/cause-attribution/driver-taxonomy";
import {
  DIRECT_MEASUREMENT_TIMING,
  computeEventTiming,
} from "@/features/cause-attribution/temporal";
import { computeDirectionFit } from "@/features/cause-attribution/direction";
import { computeCauseConfidence } from "@/features/cause-attribution/confidence";
import { classifyCause } from "@/features/cause-attribution/classification";
import type {
  CauseAttributionResult,
  CauseContradiction,
  CauseDriver,
  CauseDriverType,
  CauseEvidenceCoverage,
  CauseSnapshot,
  CauseTemporalFit,
} from "@/features/cause-attribution/types";

/**
 * Phase 3A — architectural placement. Sits immediately after Intelligence
 * Fusion (Phase 5H) and before Signal/Radar enrichment, consuming Fusion's
 * own already-built `FusedSituation`s PLUS the same raw fact families
 * Fusion itself was built from (`financialEvents`/`marketFacts`/
 * `sectorFacts` — already assembled once by the Fact Builder, never
 * refetched). This is an isolated deterministic module, not a parallel
 * engine: it recomputes NOTHING Fusion already decided (scope, importance,
 * confidence, relevance all stay Fusion's own) — it only adds the ONE new
 * cross-cutting judgment nothing upstream makes: "why is this probably
 * happening." Called once per Fusion run, from
 * `intelligence-engine/service.ts`'s `buildWavjorIntelligenceContext()`
 * right after Fusion succeeds (same isolation discipline as Fusion/Brain:
 * an unexpected failure degrades to `[]`, never breaks the context) —
 * Signal Engine and Radar Engine then both read the result straight off
 * the shared `WavjorIntelligenceContext`, never recomputing cause logic of
 * their own (Phase 3K/3L).
 *
 * Zero new provider calls, zero LLM calls: every input here was already
 * fetched/computed for Fusion.
 */

export type CauseAttributionFactsInput = {
  financialEvents: FinancialEvent[];
  marketFacts: MarketFact[];
  sectorFacts: SectorFact[];
};

function windowTradingDays(window: MarketFactWindow | null): number | null {
  if (!window) return null;
  return MOMENTUM_WINDOWS.find((entry) => entry.window === window)?.tradingDays ?? null;
}

const MATERIALITY_SCORE: Record<FinancialEvent["materiality"], number> = {
  HIGH: 30,
  MODERATE: 15,
  LOW: 5,
};
const EVENT_CONFIDENCE_SCORE: Record<FinancialEvent["confidence"], number> = {
  HIGH: 20,
  MODERATE: 10,
  LOW: 0,
};
const TEMPORAL_SCORE_BONUS: Record<CauseTemporalFit, number> = {
  STRONG: 10,
  MODERATE: 5,
  WEAK: 0,
  UNKNOWN: 0,
};
/** Direct-measurement (market/sector) drivers get a flat, honest mid-range score — always lower than a high-materiality/high-confidence/strong-timing event driver (40+30+20+10=100 max), never higher, so a real catalyst always outranks pure price context when both exist. */
const DIRECT_MEASUREMENT_BASE_SCORE = 50;

function scoreEventDriver(event: FinancialEvent, temporalFit: CauseTemporalFit): number {
  if (event.isSimulated) return 0;
  const score =
    40 +
    MATERIALITY_SCORE[event.materiality] +
    EVENT_CONFIDENCE_SCORE[event.confidence] +
    TEMPORAL_SCORE_BONUS[temporalFit];
  return Math.min(100, Math.max(0, score));
}

function resolveEventDriver(
  item: FusedEvidence,
  situation: FusedSituation,
  financialEvents: FinancialEvent[],
): CauseDriver | null {
  const event = financialEvents.find((candidate) => candidate.id === item.refId);
  if (!event) return null;

  const timing = computeEventTiming({
    eventEffectiveAt: event.effectiveAt,
    situationObservedAt: situation.observedAt,
    windowTradingDays: windowTradingDays(situation.window),
  });
  const driverType = driverTypeForEvent(event.eventType);

  return {
    driverType,
    isCatalystLike: isCatalystLikeDriverType(driverType),
    evidenceRefId: event.id,
    family: "event",
    direction: event.direction,
    effectiveAt: event.effectiveAt ?? situation.observedAt,
    observedAt: situation.observedAt,
    provenance: event.provenance,
    isSimulated: event.isSimulated,
    supportScore: scoreEventDriver(event, timing.temporalFit),
    timing: timing.timing,
    temporalFit: timing.temporalFit,
    reasonCode: timing.reasonCode,
    // Phase 3J evidence-retention fix: real headline/source preserved from
    // FinancialEvent's own already-real fields — never a full article body,
    // and a source URL is only ever surfaced for a genuinely live event
    // (a simulated event's `sourceArticleIds` are stable mock ids, not real
    // URLs — see event-intelligence/types.ts's own doc comment).
    headline: event.canonicalTitle,
    sourceName: event.sourceFamilies[0] ?? null,
    sourceUrl: event.isSimulated ? null : (event.sourceArticleIds[0] ?? null),
    rawMetricValue: null,
    benchmarkSymbol: null,
  };
}

/** `factType`s this module treats as causally meaningful supporting evidence — `PRICE`/`DAILY_RETURN`/`PERIOD_RETURN` (never populated in V1), `POSITION_52W`, and `CORRELATION` are real but not "why did this move" evidence, so they're deliberately excluded rather than forced into a driver type. */
const MARKET_FACT_DRIVER: Partial<Record<MarketFact["factType"], CauseDriverType>> = {
  MOMENTUM: "MOMENTUM",
  BENCHMARK_RELATIVE_RETURN: "RELATIVE_STRENGTH",
  VOLATILITY: "VOLATILITY",
  VOLATILITY_PERCENTILE: "VOLATILITY",
  VOLUME: "VOLUME",
};

function resolveMarketDriver(item: FusedEvidence, marketFacts: MarketFact[]): CauseDriver | null {
  const fact = marketFacts.find((candidate) => candidate.id === item.refId);
  if (!fact) return null;
  const driverType = MARKET_FACT_DRIVER[fact.factType];
  if (!driverType) return null;

  return {
    driverType,
    isCatalystLike: false,
    evidenceRefId: fact.id,
    family: item.family,
    direction: item.direction ?? "UNKNOWN",
    effectiveAt: fact.observedAt,
    observedAt: fact.observedAt,
    provenance: fact.isSimulated ? "FALLBACK" : "LIVE",
    isSimulated: fact.isSimulated,
    supportScore: fact.isSimulated
      ? 0
      : Math.min(100, DIRECT_MEASUREMENT_BASE_SCORE + TEMPORAL_SCORE_BONUS.STRONG),
    timing: DIRECT_MEASUREMENT_TIMING.timing,
    temporalFit: DIRECT_MEASUREMENT_TIMING.temporalFit,
    reasonCode: DIRECT_MEASUREMENT_TIMING.reasonCode,
    headline: null,
    sourceName: null,
    sourceUrl: null,
    rawMetricValue: fact.value,
    benchmarkSymbol: fact.benchmarkSymbol,
  };
}

/** `MOVE_CLASSIFICATION` is a categorical label (COMPANY_SPECIFIC/SECTOR_ALIGNED/...), not a scorable numeric driver — excluded here the same way `POSITION_52W`/`CORRELATION` are above. */
const SECTOR_FACT_DRIVER: Partial<Record<SectorFact["factType"], CauseDriverType>> = {
  SECTOR_RELATIVE_RETURN: "RELATIVE_STRENGTH",
  SECTOR_BENCHMARK_RETURN: "SECTOR_MOVE",
  SECTOR_VS_MARKET_RETURN: "SECTOR_MOVE",
};

function resolveSectorDriver(item: FusedEvidence, sectorFacts: SectorFact[]): CauseDriver | null {
  const fact = sectorFacts.find((candidate) => candidate.id === item.refId);
  if (!fact || fact.factType === "MOVE_CLASSIFICATION") return null;
  const driverType = SECTOR_FACT_DRIVER[fact.factType];
  if (!driverType) return null;

  return {
    driverType,
    isCatalystLike: false,
    evidenceRefId: fact.id,
    family: "sector",
    direction: item.direction ?? "UNKNOWN",
    effectiveAt: fact.observedAt,
    observedAt: fact.observedAt,
    provenance: fact.provenance,
    isSimulated: fact.isSimulated,
    supportScore: fact.isSimulated
      ? 0
      : Math.min(100, DIRECT_MEASUREMENT_BASE_SCORE + TEMPORAL_SCORE_BONUS.STRONG),
    timing: DIRECT_MEASUREMENT_TIMING.timing,
    temporalFit: DIRECT_MEASUREMENT_TIMING.temporalFit,
    reasonCode: DIRECT_MEASUREMENT_TIMING.reasonCode,
    headline: null,
    sourceName: null,
    sourceUrl: null,
    rawMetricValue: fact.value,
    benchmarkSymbol: fact.benchmarkSymbol,
  };
}

/**
 * `"company"`/`"relationship"`/`"signal"` families are deliberately never
 * resolved into a driver — Fusion's own doc comments already establish
 * fundamentals as background-only (`CONTEXT_ONLY`, never load-bearing) and
 * evaluator signals as additive relevance context, never independent
 * structural proof (Fusion Rules #7/#9). `"macro"` is excluded too: Fusion
 * Rule #6 attaches macro context to `MARKET_MOVE` situations specifically
 * as `CONTEXT_ONLY` with no causal claim ("Fusion asserts no market
 * direction from it, no predictions") — Cause Attribution respects that
 * existing rule rather than overriding it with a new causal reading.
 */
function resolveDriver(
  item: FusedEvidence,
  situation: FusedSituation,
  facts: CauseAttributionFactsInput,
): CauseDriver | null {
  if (item.family === "event") return resolveEventDriver(item, situation, facts.financialEvents);
  if (item.family === "market" || item.family === "volume") {
    return resolveMarketDriver(item, facts.marketFacts);
  }
  if (item.family === "sector") return resolveSectorDriver(item, facts.sectorFacts);
  return null;
}

function buildContradictions(
  liveDrivers: CauseDriver[],
  situationDirection: FinancialEventDirection,
): CauseContradiction[] {
  const contradictions: CauseContradiction[] = [];
  for (const driver of liveDrivers) {
    if (
      situationDirection !== "UNKNOWN" &&
      driver.direction !== "UNKNOWN" &&
      directionsOppose(situationDirection, driver.direction)
    ) {
      contradictions.push({
        evidenceRefId: driver.evidenceRefId,
        driverType: driver.driverType,
        direction: driver.direction,
        reasonCode: "contradiction:direction-opposes-situation",
      });
    }
    if (driver.timing === "EVENT_AFTER_MOVE") {
      contradictions.push({
        evidenceRefId: driver.evidenceRefId,
        driverType: driver.driverType,
        direction: driver.direction,
        reasonCode: "contradiction:event-after-move",
      });
    }
  }
  return contradictions.sort((a, b) => a.evidenceRefId.localeCompare(b.evidenceRefId));
}

function computeEvidenceCoverage(liveDrivers: CauseDriver[]): CauseEvidenceCoverage {
  const distinctFamilies = new Set(liveDrivers.map((driver) => driver.family));
  if (distinctFamilies.size >= 3) return "HIGH";
  if (distinctFamilies.size === 2) return "MODERATE";
  return "LOW";
}

const TEMPORAL_FIT_RANK: Record<CauseTemporalFit, number> = {
  STRONG: 3,
  MODERATE: 2,
  WEAK: 1,
  UNKNOWN: 0,
};

function strongestTemporalFit(drivers: CauseDriver[]): CauseTemporalFit {
  if (drivers.length === 0) return "UNKNOWN";
  return drivers.reduce<CauseTemporalFit>(
    (best, driver) =>
      TEMPORAL_FIT_RANK[driver.temporalFit] > TEMPORAL_FIT_RANK[best] ? driver.temporalFit : best,
    "UNKNOWN",
  );
}

/**
 * Builds the deterministic Cause Attribution result for ONE `FusedSituation`.
 * Pure, synchronous, no I/O — every input was already computed by Fusion/
 * the Fact Builder. See this file's own top doc comment for the full
 * architectural placement rationale.
 */
export function buildCauseAttribution(
  situation: FusedSituation,
  facts: CauseAttributionFactsInput,
): CauseAttributionResult {
  const allDrivers = situation.evidence
    .map((item) => resolveDriver(item, situation, facts))
    .filter((driver): driver is CauseDriver => driver !== null);

  const liveDrivers = allDrivers.filter(
    (driver) => !driver.isSimulated && isEvidentiaryProvenance(driver.provenance),
  );
  const hasAnyLiveEvidence = liveDrivers.length > 0;

  const candidatePrimaryDriver =
    liveDrivers
      .filter((driver) => driver.isCatalystLike)
      .sort(
        (a, b) => b.supportScore - a.supportScore || a.evidenceRefId.localeCompare(b.evidenceRefId),
      )[0] ?? null;

  const directionFitResult = computeDirectionFit(
    situation.direction,
    allDrivers.map((driver) => driver.direction),
  );
  const contradictions = buildContradictions(liveDrivers, situation.direction);
  const evidenceCoverage = computeEvidenceCoverage(liveDrivers);

  const classificationResult = classifyCause({
    candidatePrimaryDriver,
    liveDriverCount: liveDrivers.length,
    directionFit: directionFitResult.fit,
    evidenceCoverage,
    contradictionCount: contradictions.length,
    hasAnyLiveEvidence,
  });

  // A primary driver is only ever named when the classification actually
  // earned it (Phase 3F: "Do not force a primary causal event when the
  // evidence only supports a multi-factor explanation") — CONTRIBUTING_FACTORS
  // and CAUSE_UNKNOWN never carry one, even if a candidate existed.
  const primaryDriver =
    classificationResult.classification === "CONFIRMED_CATALYST" ||
    classificationResult.classification === "LIKELY_DRIVER"
      ? candidatePrimaryDriver
      : null;

  const supportingDrivers = allDrivers
    .filter((driver) => driver !== primaryDriver)
    .sort(
      (a, b) => b.supportScore - a.supportScore || a.evidenceRefId.localeCompare(b.evidenceRefId),
    );

  // The overall temporal fit reflects the CATALYST-LIKE candidate's own
  // timing whenever one exists — even one that didn't qualify as
  // `primaryDriver` (e.g. good direction but weak/AFTER timing) — because
  // that candidate is what "how well-timed is the explanation" is actually
  // asking about (Phase 3D). A momentum/volume/sector driver's trivial
  // "concurrent with itself" STRONG reading must never mask a genuinely
  // badly-timed event behind it. Only when NO catalyst-like candidate
  // exists at all (a pure supporting-evidence case, Phase 3N) does this
  // fall back to the strongest available direct-measurement fit.
  const overallTemporalFit = candidatePrimaryDriver
    ? candidatePrimaryDriver.temporalFit
    : strongestTemporalFit(liveDrivers);

  const confidence = computeCauseConfidence({
    hasPrimaryDriver: primaryDriver !== null,
    primaryDriverIsCatalystLike: primaryDriver?.isCatalystLike ?? false,
    temporalFit: overallTemporalFit,
    directionFit: directionFitResult.fit,
    evidenceCoverage,
    contradictionCount: contradictions.length,
    isSimulated: situation.isSimulated,
  });

  return {
    situationId: situation.id,
    subjectSymbol: situation.primaryEntity,
    classification: classificationResult.classification,
    primaryDriver,
    supportingDrivers,
    contradictingEvidence: contradictions,
    confidenceScore: confidence.score,
    temporalFit: overallTemporalFit,
    directionFit: directionFitResult.fit,
    evidenceCoverage,
    reasonCodes: [
      ...classificationResult.reasonCodes,
      directionFitResult.reasonCode,
      ...confidence.reasons,
    ],
    observedAt: situation.observedAt,
    // Fail-closed on the underlying situation (Fusion Rule #13) — never a
    // separately-derived flag that could disagree with the anchor.
    isSimulated: situation.isSimulated,
    provenance: situation.provenance,
  };
}

/** Batch helper — one result per situation, same order, never re-sorted (a caller that wants ranking does it on the results, not here). */
export function buildCauseAttributions(
  situations: FusedSituation[],
  facts: CauseAttributionFactsInput,
): CauseAttributionResult[] {
  return situations.map((situation) => buildCauseAttribution(situation, facts));
}

/**
 * Phase 3K/3L — the compact projection Signal Engine and Radar Engine
 * attach to their OWN persisted records. Drops `situationId`/`subjectSymbol`/
 * `observedAt`/`isSimulated`/`provenance` — the parent `WavjorSignal`/
 * `RadarSituation` already carries its own honest versions of every one of
 * those (never duplicated, never re-derived). Neither engine recomputes
 * cause logic of its own — this is purely a re-shaping of the already-
 * computed `CauseAttributionResult`.
 */
export function toCauseSnapshot(result: CauseAttributionResult): CauseSnapshot {
  return {
    classification: result.classification,
    primaryDriver: result.primaryDriver,
    supportingDrivers: result.supportingDrivers,
    contradictingEvidence: result.contradictingEvidence,
    confidenceScore: result.confidenceScore,
    temporalFit: result.temporalFit,
    directionFit: result.directionFit,
    reasonCodes: result.reasonCodes,
  };
}

/** Looks up the cause result for a specific `FusedSituation.id` — the one lookup key both Signal Engine (via its primary evidence ref's `refId`) and Radar Engine (via its anchor situation's own `id`) already have on hand. */
export function findCauseAttributionForSituation(
  causeAttributions: CauseAttributionResult[],
  situationId: string,
): CauseAttributionResult | null {
  return causeAttributions.find((result) => result.situationId === situationId) ?? null;
}
