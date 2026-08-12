import type { SignalRecord } from "@/features/signal-engine/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Test-only fixture builders for Background Intelligence — never imported
 * by production code. Defaults describe one live, fresh, high-relevance
 * HOLDING signal / OWNED radar situation on AAPL; individual tests override
 * what they exercise.
 */

export const BI_FIXTURE_TIME = "2026-08-10T12:00:00.000Z";

export function buildSignalRecordFixture(overrides: Partial<SignalRecord> = {}): SignalRecord {
  return {
    signalId: "sig:asset:AAPL",
    entityType: "asset",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: ["fixture"],
    strength: { score: 80, band: "STRONG", components: ["fixture"] },
    actionDirection: "CONSIDER_NEW_POSITION",
    actionReasons: ["fixture"],
    relevance: {
      tier: "HOLDING",
      positionWeightPercent: 12.5,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: false,
      reasons: ["fixture"],
    },
    timeHorizon: "SHORT",
    horizonReasons: [],
    review: {
      reviewAfterDays: 14,
      reviewAt: "2026-08-24T12:00:00.000Z",
      basis: "HORIZON_DEFAULT",
      catalystRefId: null,
      reasons: [],
    },
    invalidationConditions: [],
    evidence: [
      {
        refId: "fus:asset_move:asset:AAPL:movement:5D",
        situationType: "ASSET_MOVE",
        subjectKey: "asset:AAPL:movement:5D",
        direction: "POSITIVE",
        importanceBand: "HIGH",
        confidenceScore: 80,
        window: "5D",
        role: "PRIMARY",
        evidenceFamilies: ["market"],
        conflictCount: 0,
        observedAt: BI_FIXTURE_TIME,
        effectiveAt: BI_FIXTURE_TIME,
        isSimulated: false,
        provenance: "LIVE",
        supportStatus: "SUPPORTING",
        reasonCode: "supporting:primary",
      },
    ],
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE",
    isSimulated: false,
    compliance: { actionEligible: true, reasons: ["compliance:passed"] },
    cause: null,
    lifecycle: "NEW",
    createdAt: BI_FIXTURE_TIME,
    updatedAt: BI_FIXTURE_TIME,
    historyEventCount: 0,
    ...overrides,
  };
}

export function buildRadarSituationRecordFixture(
  overrides: Partial<RadarSituationRecord> = {},
): RadarSituationRecord {
  return {
    radarSituationId: "radar:asset_move:asset:AAPL:movement:5D",
    identityKey: "asset_move:asset:AAPL:movement:5D",
    area: "PORTFOLIO_IMPACT",
    situationType: "ASSET_MOVE",
    primarySymbol: "AAPL",
    affectedAssets: ["AAPL"],
    summaryFacts: ["type=ASSET_MOVE", "asset=AAPL", "direction=POSITIVE", "window=5D"],
    direction: "POSITIVE",
    magnitude: { band: "HIGH", reasons: ["fixture"] },
    severity: { score: 80, band: "CRITICAL", components: ["fixture"] },
    timeSensitivity: "IMMEDIATE",
    relevance: { tier: "OWNED", personalImpact: 90, reasons: ["fixture"] },
    novelty: "FIRST_DETECTION",
    evidenceQuality: { liveSupportingCount: 1, familyCount: 1, maxConfidenceScore: 80 },
    evidence: [
      {
        refId: "fus:asset_move:asset:AAPL:movement:5D",
        kind: "fused-situation",
        situationType: "ASSET_MOVE",
        subjectKey: "asset:AAPL:movement:5D",
        direction: "POSITIVE",
        importanceBand: "HIGH",
        confidenceScore: 80,
        window: "5D",
        evidenceFamilies: ["market"],
        observedAt: BI_FIXTURE_TIME,
        effectiveAt: BI_FIXTURE_TIME,
        isSimulated: false,
        provenance: "LIVE",
        supportStatus: "SUPPORTING",
        reasonCode: "supporting:live-fresh-directional",
      },
    ],
    signalLink: null,
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE",
    isSimulated: false,
    cause: null,
    routing: {
      dashboardEligible: true,
      notificationCenterEligible: true,
      pushEligible: false,
      reasons: [],
    },
    lifecycle: "NEW",
    reasonCodes: ["fixture"],
    firstDetectedAt: BI_FIXTURE_TIME,
    lastChangedAt: BI_FIXTURE_TIME,
    lastObservedAt: BI_FIXTURE_TIME,
    createdAt: BI_FIXTURE_TIME,
    updatedAt: BI_FIXTURE_TIME,
    historyEventCount: 0,
    ...overrides,
  };
}
