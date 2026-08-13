import type { CauseSnapshot } from "@/features/cause-attribution/types";
import type {
  RadarEvidenceQuality,
  RadarSeverity,
  RadarSignalLink,
  RadarSituationRecord,
} from "@/features/radar-engine/types";
import type { ThesisInterpretationAssessment } from "@/features/thesis-lifecycle/interpreter";
import type { ThesisSnapshot } from "@/features/thesis-lifecycle/types";

/**
 * Test-only fixture builders for the Thesis Lifecycle module — never
 * imported by production code. Defaults describe an evidence profile that
 * clears the early-setup gate but not the confirmation threshold (score
 * ~41, see module-level tests for the exact arithmetic).
 */

export const THESIS_FIXTURE_EVALUATED_AT = "2026-08-12T12:00:00.000Z";

export function buildCauseSnapshot(overrides: Partial<CauseSnapshot> = {}): CauseSnapshot {
  return {
    classification: "LIKELY_DRIVER",
    primaryDriver: null,
    supportingDrivers: [],
    contradictingEvidence: [],
    confidenceScore: 70,
    temporalFit: "STRONG",
    directionFit: "ALIGNED",
    reasonCodes: ["fixture"],
    ...overrides,
  };
}

export function buildRadarSeverity(overrides: Partial<RadarSeverity> = {}): RadarSeverity {
  return { score: 60, band: "IMPORTANT", components: ["fixture"], ...overrides };
}

export function buildRadarEvidenceQuality(
  overrides: Partial<RadarEvidenceQuality> = {},
): RadarEvidenceQuality {
  return { liveSupportingCount: 2, familyCount: 2, maxConfidenceScore: 80, ...overrides };
}

export function buildRadarSignalLinkFixture(
  overrides: Partial<RadarSignalLink> = {},
): RadarSignalLink {
  return {
    signalId: "sig:asset:AAPL",
    lifecycle: "ACTIVE",
    direction: "POSITIVE",
    strengthBand: "STRONG",
    strengthScore: 71,
    actionDirection: "WATCH",
    updatedAt: THESIS_FIXTURE_EVALUATED_AT,
    provenance: "LIVE",
    isSimulated: false,
    ...overrides,
  };
}

export function buildThesisAssessment(
  overrides: Partial<ThesisInterpretationAssessment> = {},
): ThesisInterpretationAssessment {
  return {
    severity: buildRadarSeverity(),
    evidenceQuality: buildRadarEvidenceQuality(),
    freshness: "FRESH",
    isSimulated: false,
    provenance: "LIVE",
    direction: "POSITIVE",
    signalLink: null,
    cause: null,
    ...overrides,
  };
}

export function buildThesisSnapshot(overrides: Partial<ThesisSnapshot> = {}): ThesisSnapshot {
  return {
    state: "EARLY_SETUP",
    sinceAt: THESIS_FIXTURE_EVALUATED_AT,
    previousState: null,
    reasonCodes: ["thesis:early-setup-created"],
    confirmationScore: 41,
    horizon: "SWING",
    cause: null,
    materialUpdates: [],
    ...overrides,
  };
}

/** A minimal, self-consistent `RadarSituationRecord` for `builder.ts` tests — real field shapes, fixture content. */
export function buildRadarSituationRecordFixture(
  overrides: Partial<RadarSituationRecord> = {},
): RadarSituationRecord {
  return {
    radarSituationId: "radar:asset_move:asset:AAPL:movement:5D",
    identityKey: "asset_move:asset:AAPL:movement:5D",
    area: "OPPORTUNITY",
    situationType: "ASSET_MOVE",
    primarySymbol: "AAPL",
    affectedAssets: ["AAPL"],
    summaryFacts: ["type=ASSET_MOVE", "direction=POSITIVE", "asset=AAPL", "window=5D"],
    direction: "POSITIVE",
    magnitude: { band: "HIGH", reasons: ["fixture"] },
    severity: buildRadarSeverity(),
    timeSensitivity: "ELEVATED",
    relevance: { tier: "WATCHLIST", personalImpact: 60, reasons: ["fixture"] },
    novelty: "NO_MEANINGFUL_CHANGE",
    evidenceQuality: buildRadarEvidenceQuality(),
    evidence: [],
    signalLink: null,
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE",
    isSimulated: false,
    cause: null,
    routing: {
      dashboardEligible: true,
      notificationCenterEligible: false,
      pushEligible: false,
      reasons: ["fixture"],
    },
    lifecycle: "ACTIVE",
    reasonCodes: ["fixture"],
    firstDetectedAt: THESIS_FIXTURE_EVALUATED_AT,
    lastChangedAt: THESIS_FIXTURE_EVALUATED_AT,
    lastObservedAt: THESIS_FIXTURE_EVALUATED_AT,
    createdAt: THESIS_FIXTURE_EVALUATED_AT,
    updatedAt: THESIS_FIXTURE_EVALUATED_AT,
    historyEventCount: 1,
    ...overrides,
  };
}
