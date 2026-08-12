import type { FusedSituation } from "@/features/intelligence-fusion/types";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { WavjorSignal } from "@/features/signal-engine/types";
import type { RadarEngineInput } from "@/features/radar-engine/types";

/**
 * Test-only fixture builders for the Radar Engine — never imported by
 * production code. Defaults describe one live, fresh, high-quality
 * POSITIVE asset-move situation on AAPL at a fixed evaluation clock;
 * individual tests override what they exercise.
 */

export const RADAR_FIXTURE_EVALUATED_AT = "2026-08-10T12:00:00.000Z";

export function buildRadarFusedSituation(overrides: Partial<FusedSituation> = {}): FusedSituation {
  return {
    id: "fus:asset_move:asset:AAPL:movement:5D",
    situationType: "ASSET_MOVE",
    subjectKey: "asset:AAPL:movement:5D",
    primaryEntity: "AAPL",
    affectedAssets: ["AAPL"],
    scope: "COMPANY_SPECIFIC",
    direction: "POSITIVE",
    window: "5D",
    importance: { score: 70, band: "HIGH", reasons: ["fixture"] },
    confidence: { score: 80, reasons: ["fixture"] },
    timeHorizon: "UNKNOWN",
    novelty: "UNKNOWN",
    relevance: { tier: "NONE", reasons: [], maxAffectedWeightPercent: null },
    evidence: [
      {
        refId: "mf:AAPL:MOMENTUM:5D",
        family: "market",
        association: "CONFIRMED_RELATIONSHIP",
        direction: "POSITIVE",
        summaryKey: "market:momentum:5D=+4.2",
        isSimulated: false,
        provenance: "LIVE",
      },
    ],
    supportingFactIds: ["mf:AAPL:MOMENTUM:5D"],
    supportingEventIds: [],
    supportingRelationshipEdgeIds: [],
    supportingSignalIds: [],
    conflicts: [],
    uncertaintyReasons: [],
    researchNeed: "NONE",
    observedAt: RADAR_FIXTURE_EVALUATED_AT,
    effectiveAt: RADAR_FIXTURE_EVALUATED_AT,
    isSimulated: false,
    provenance: "LIVE",
    ...overrides,
  };
}

/** A corroborating live COMPANY_EVENT situation on the same asset — its own real situation (own event id), distinct Radar identity. */
export function buildRadarEventSituation(overrides: Partial<FusedSituation> = {}): FusedSituation {
  return buildRadarFusedSituation({
    id: "fus:company_event:asset:AAPL:event:e1",
    situationType: "COMPANY_EVENT",
    subjectKey: "asset:AAPL:event:e1",
    window: null,
    evidence: [
      {
        refId: "evt:e1",
        family: "event",
        association: "CONFIRMED_RELATIONSHIP",
        direction: "POSITIVE",
        summaryKey: "event:EARNINGS_REPORT:POSITIVE",
        isSimulated: false,
        provenance: "LIVE",
      },
      {
        refId: "mf:AAPL:MOMENTUM:5D",
        family: "market",
        association: "CO_OCCURRING",
        direction: "POSITIVE",
        summaryKey: "market:momentum:5D=+4.2",
        isSimulated: false,
        provenance: "LIVE",
      },
    ],
    supportingEventIds: ["evt:e1"],
    ...overrides,
  });
}

export function buildRadarEvaluatorSignal(
  overrides: Partial<IntelligenceSignal> = {},
): IntelligenceSignal {
  return {
    id: "eval-signal-1",
    evaluator: "concentration",
    entity: { type: "portfolio", symbol: null, label: "Portfolio" },
    direction: "negative",
    strength: "STRONG",
    confidence: 80,
    personalImpact: 70,
    priority: 75,
    priorityBand: "HIGH",
    status: "active",
    headline: "fixture",
    description: "fixture",
    evidence: [],
    createdAt: RADAR_FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}

export function buildWavjorSignalFixture(overrides: Partial<WavjorSignal> = {}): WavjorSignal {
  return {
    signalId: "sig:asset:AAPL",
    entityType: "asset",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: ["fixture"],
    strength: { score: 71, band: "STRONG", components: ["fixture"] },
    actionDirection: "WATCH",
    actionReasons: ["fixture"],
    relevance: {
      tier: "NONE",
      positionWeightPercent: null,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: false,
      reasons: [],
    },
    timeHorizon: "VERY_SHORT",
    horizonReasons: [],
    review: {
      reviewAfterDays: 2,
      reviewAt: "2026-08-12T12:00:00.000Z",
      basis: "HORIZON_DEFAULT",
      catalystRefId: null,
      reasons: [],
    },
    invalidationConditions: [],
    evidence: [],
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE",
    isSimulated: false,
    compliance: { actionEligible: true, reasons: ["compliance:passed"] },
    cause: null,
    lifecycle: "ACTIVE",
    createdAt: RADAR_FIXTURE_EVALUATED_AT,
    updatedAt: RADAR_FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}

export function buildRadarInput(overrides: Partial<RadarEngineInput> = {}): RadarEngineInput {
  return {
    situations: [buildRadarFusedSituation()],
    fusionMeta: {
      hasVerifiedLiveEventEvidence: false,
      hasSimulatedEventEvidence: false,
      hasMacroEvidence: false,
    },
    evaluatorSignals: [],
    wavjorSignals: [],
    holdings: [],
    watchlistSymbols: [],
    evaluatedAt: RADAR_FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}
