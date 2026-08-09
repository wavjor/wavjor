import type { FusedSituation } from "@/features/intelligence-fusion/types";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { SignalEngineInput } from "@/features/signal-engine/types";

/**
 * Test-only fixture builders for the Signal Engine — never imported by
 * production code (same rule as every other feature's `test-fixtures.ts`).
 * Defaults describe one live, fresh, high-quality POSITIVE situation on
 * AAPL at a fixed evaluation clock; individual tests override what they
 * exercise.
 */

export const FIXTURE_EVALUATED_AT = "2026-08-09T12:00:00.000Z";

export function buildSituation(overrides: Partial<FusedSituation> = {}): FusedSituation {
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
    observedAt: FIXTURE_EVALUATED_AT,
    effectiveAt: FIXTURE_EVALUATED_AT,
    isSimulated: false,
    provenance: "LIVE",
    ...overrides,
  };
}

export function buildEvaluatorSignal(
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
    createdAt: FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}

export function buildEngineInput(overrides: Partial<SignalEngineInput> = {}): SignalEngineInput {
  return {
    situations: [buildSituation()],
    fusionMeta: {
      hasVerifiedLiveEventEvidence: false,
      hasSimulatedEventEvidence: false,
      hasMacroEvidence: false,
    },
    evaluatorSignals: [],
    holdings: [],
    watchlistSymbols: [],
    evaluatedAt: FIXTURE_EVALUATED_AT,
    ...overrides,
  };
}

/** A second, corroborating live situation on the same asset (event-anchored) — used to build strong multi-family support. */
export function buildEventSituation(overrides: Partial<FusedSituation> = {}): FusedSituation {
  return buildSituation({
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
