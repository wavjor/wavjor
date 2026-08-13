import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { CauseDriver, CauseSnapshot } from "@/features/cause-attribution/types";
import type { ThesisSnapshot } from "@/features/thesis-lifecycle/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionGuidanceAssessment } from "@/features/decision-guidance/types";

/**
 * Radar Presentation Visual Verification Harness — dev-only fixture data.
 *
 * Deliberately NOT imported from any `test-fixtures.ts` module (those are
 * documented "never imported by production code" — this directory, even
 * though NODE_ENV-gated, is still part of the app bundle graph). These are
 * hand-built `RadarSituationRecord`s using the real Radar Engine / Cause
 * Attribution / Thesis Lifecycle / Personal Relevance / Decision Guidance
 * type contracts, covering the scenarios the presentation layer needs to
 * demonstrate. Never imported by any production code path — `page.tsx` in
 * this same directory is the only consumer, and that page 404s outside
 * `NODE_ENV === "development"` (see its own doc comment).
 *
 * No network I/O, no Supabase, no provider calls — every field is a
 * hardcoded literal.
 */

const FIXTURE_TIME = "2026-08-13T18:00:00.000Z";

function driver(overrides: Partial<CauseDriver> = {}): CauseDriver {
  return {
    driverType: "MOMENTUM",
    isCatalystLike: false,
    evidenceRefId: `ev-${Math.random().toString(36).slice(2)}`,
    family: "market",
    direction: "POSITIVE",
    effectiveAt: FIXTURE_TIME,
    observedAt: FIXTURE_TIME,
    provenance: "LIVE",
    isSimulated: false,
    supportScore: 70,
    timing: "EVENT_DURING_MOVE",
    temporalFit: "STRONG",
    reasonCode: "fixture",
    headline: null,
    sourceName: null,
    sourceUrl: null,
    rawMetricValue: null,
    benchmarkSymbol: null,
    ...overrides,
  };
}

function causeSnapshot(overrides: Partial<CauseSnapshot> = {}): CauseSnapshot {
  return {
    classification: "LIKELY_DRIVER",
    primaryDriver: null,
    supportingDrivers: [],
    contradictingEvidence: [],
    confidenceScore: 65,
    temporalFit: "STRONG",
    directionFit: "ALIGNED",
    reasonCodes: ["fixture"],
    ...overrides,
  };
}

function thesisSnapshot(overrides: Partial<ThesisSnapshot> = {}): ThesisSnapshot {
  return {
    state: "EARLY_SETUP",
    sinceAt: FIXTURE_TIME,
    previousState: null,
    reasonCodes: ["fixture"],
    confirmationScore: 55,
    horizon: "SWING",
    cause: null,
    materialUpdates: [],
    ...overrides,
  };
}

function personalRelevance(
  overrides: Partial<PersonalRelevanceAssessment> = {},
): PersonalRelevanceAssessment {
  return {
    relevanceClass: "MARKET_WIDE",
    isHeld: false,
    isWatchlisted: false,
    portfolioWeightPercent: 0,
    riskAlignment: "ALIGNED",
    horizonAlignment: "ALIGNED",
    reasonCodes: ["fixture"],
    ...overrides,
  };
}

function decisionGuidance(
  overrides: Partial<DecisionGuidanceAssessment> = {},
): DecisionGuidanceAssessment {
  return {
    setupQuality: { score: 60, band: "WATCHING", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 50, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "MONITOR",
    strongActionEligibility: "BLOCKED_INSUFFICIENT_EVIDENCE",
    positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: ["fixture"] },
    reasonCodes: ["fixture"],
    ...overrides,
  };
}

function baseRecord(overrides: Partial<RadarSituationRecord>): RadarSituationRecord {
  const symbol = overrides.primarySymbol ?? "AAPL";
  return {
    radarSituationId: `radar:preview:${symbol}`,
    identityKey: `asset_move:asset:${symbol}:movement:5D`,
    area: "OPPORTUNITY",
    situationType: "ASSET_MOVE",
    primarySymbol: symbol,
    affectedAssets: [symbol],
    summaryFacts: [`type=ASSET_MOVE`, `asset=${symbol}`, `direction=POSITIVE`, `window=5D`],
    direction: "POSITIVE",
    magnitude: { band: "HIGH", reasons: ["fixture"] },
    severity: { score: 45, band: "NORMAL", components: ["fixture"] },
    timeSensitivity: "ROUTINE",
    relevance: { tier: "OPPORTUNITY", personalImpact: 55, reasons: ["fixture"] },
    novelty: "FIRST_DETECTION",
    evidenceQuality: { liveSupportingCount: 2, familyCount: 2, maxConfidenceScore: 75 },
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
    firstDetectedAt: FIXTURE_TIME,
    lastChangedAt: FIXTURE_TIME,
    lastObservedAt: FIXTURE_TIME,
    createdAt: FIXTURE_TIME,
    updatedAt: FIXTURE_TIME,
    historyEventCount: 1,
    ...overrides,
  };
}

export type PreviewScenario = {
  key: string;
  label: string;
  record: RadarSituationRecord;
};

/** Scenario A — discovery origin, never held/watched, CAUSE_UNKNOWN, INVESTIGATE. */
const SCENARIO_A_DISCOVERY = baseRecord({
  primarySymbol: "NVDA",
  direction: "POSITIVE",
  relevance: { tier: "OPPORTUNITY", personalImpact: 60, reasons: ["fixture"] },
  severity: { score: 55, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "CAUSE_UNKNOWN",
    supportingDrivers: [
      driver({ driverType: "RELATIVE_STRENGTH" }),
      driver({ driverType: "MOMENTUM" }),
    ],
  }),
  thesis: thesisSnapshot({ state: "EARLY_SETUP", confirmationScore: 58 }),
  personalRelevance: personalRelevance({ relevanceClass: "BROADER_OPPORTUNITY" }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 78, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 61, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "INVESTIGATE",
  }),
});

/** Scenario B — owned/concentrated, constructive setup, REVIEW_RISK (exposure, not thesis, is the concern). */
const SCENARIO_B_OWNED_CONCENTRATED = baseRecord({
  primarySymbol: "BTC",
  direction: "POSITIVE",
  relevance: { tier: "OWNED", personalImpact: 80, reasons: ["fixture"] },
  severity: { score: 50, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    confidenceScore: 72,
    supportingDrivers: [
      driver({ driverType: "MOMENTUM" }),
      driver({ driverType: "RELATIVE_STRENGTH" }),
    ],
  }),
  thesis: thesisSnapshot({ state: "CONFIRMED", previousState: "CONFIRMING", confirmationScore: 82 }),
  personalRelevance: personalRelevance({
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: true,
    portfolioWeightPercent: 42,
    riskAlignment: "ALIGNED",
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 85, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 60, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "REVIEW_RISK",
  }),
});

/** Scenario C — weakening thesis, held position, REVIEW_POSITION. */
const SCENARIO_C_WEAKENING = baseRecord({
  primarySymbol: "TSLA",
  direction: "NEGATIVE",
  relevance: { tier: "OWNED", personalImpact: 45, reasons: ["fixture"] },
  severity: { score: 48, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "CONTRIBUTING_FACTORS",
    confidenceScore: 40,
    supportingDrivers: [
      driver({ driverType: "MOMENTUM", direction: "NEGATIVE" }),
      driver({ driverType: "RELATIVE_STRENGTH", direction: "NEGATIVE" }),
    ],
  }),
  thesis: thesisSnapshot({ state: "WEAKENING", previousState: "CONFIRMED", confirmationScore: 30 }),
  personalRelevance: personalRelevance({
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: true,
    portfolioWeightPercent: 8,
    riskAlignment: "ALIGNED",
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 32, band: "WATCHING", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 38, band: "LOW", reasonCodes: ["fixture"] },
    action: "REVIEW_POSITION",
  }),
});

/** Scenario D — real evidence, no verified catalyst, watchlisted (not a discovery card). */
const SCENARIO_D_CAUSE_UNKNOWN = baseRecord({
  primarySymbol: "MSFT",
  direction: "POSITIVE",
  relevance: { tier: "WATCHLIST", personalImpact: 50, reasons: ["fixture"] },
  severity: { score: 42, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "CAUSE_UNKNOWN",
    supportingDrivers: [driver({ driverType: "MOMENTUM" })],
  }),
  thesis: thesisSnapshot({ state: "CONFIRMING", confirmationScore: 60 }),
  personalRelevance: personalRelevance({ relevanceClass: "RELEVANT_TO_YOU", isWatchlisted: true }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 55, band: "EARLY_SETUP", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 45, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "MONITOR",
  }),
});

/** Scenario E — high-quality but risk-misaligned opportunity; the opportunity itself must stay visible. */
const SCENARIO_E_RISK_MISMATCH = baseRecord({
  primarySymbol: "DOGE",
  direction: "POSITIVE",
  relevance: { tier: "OPPORTUNITY", personalImpact: 70, reasons: ["fixture"] },
  severity: { score: 60, band: "IMPORTANT", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    confidenceScore: 68,
    supportingDrivers: [
      driver({ driverType: "MOMENTUM" }),
      driver({ driverType: "VOLUME" }),
    ],
  }),
  thesis: thesisSnapshot({ state: "CONFIRMING", confirmationScore: 66 }),
  personalRelevance: personalRelevance({
    relevanceClass: "BROADER_OPPORTUNITY",
    riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 88, band: "EXCEPTIONAL", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 55, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "WAIT_FOR_CONFIRMATION",
  }),
});

/** Scenario F — a real, honest transition (Early Setup -> Confirming) for While You Were Away. */
const SCENARIO_F_TRANSITION = baseRecord({
  primarySymbol: "SMCI",
  direction: "POSITIVE",
  relevance: { tier: "WATCHLIST", personalImpact: 55, reasons: ["fixture"] },
  severity: { score: 40, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    confidenceScore: 70,
    supportingDrivers: [driver({ driverType: "MOMENTUM" }), driver({ driverType: "RELATIVE_STRENGTH" })],
  }),
  thesis: thesisSnapshot({ state: "CONFIRMING", previousState: "EARLY_SETUP", confirmationScore: 64 }),
  personalRelevance: personalRelevance({ relevanceClass: "RELEVANT_TO_YOU", isWatchlisted: true }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 70, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 58, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "INVESTIGATE",
  }),
});

/** Scenario G — an honest invalidation transition for While You Were Away. */
const SCENARIO_G_INVALIDATED = baseRecord({
  primarySymbol: "SPCX",
  direction: "NEGATIVE",
  relevance: { tier: "WATCHLIST", personalImpact: 35, reasons: ["fixture"] },
  severity: { score: 38, band: "NORMAL", components: ["fixture"] },
  lifecycle: "INVALIDATED",
  cause: causeSnapshot({
    classification: "CONTRIBUTING_FACTORS",
    confidenceScore: 35,
    supportingDrivers: [driver({ driverType: "MOMENTUM", direction: "NEGATIVE" })],
  }),
  thesis: thesisSnapshot({ state: "INVALIDATED", previousState: "EARLY_SETUP", confirmationScore: 10 }),
  personalRelevance: personalRelevance({ relevanceClass: "RELEVANT_TO_YOU", isWatchlisted: true }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 8, band: "IGNORE", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 20, band: "LOW", reasonCodes: ["fixture"] },
    action: "NO_ACTION",
  }),
});

/**
 * Scenario H — a purely market-wide (GENERAL relevance, no personal tie)
 * situation for "Wavjor Is Watching," demonstrating the real watch-next
 * copy (Phase 24) instead of the generic monitoring fallback.
 */
const SCENARIO_H_WATCHING = baseRecord({
  primarySymbol: "AMD",
  direction: "POSITIVE",
  relevance: { tier: "GENERAL", personalImpact: 20, reasons: ["fixture"] },
  severity: { score: 25, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "CAUSE_UNKNOWN",
    supportingDrivers: [driver({ driverType: "MOMENTUM" }), driver({ driverType: "SECTOR_MOVE" })],
  }),
  thesis: thesisSnapshot({ state: "EARLY_SETUP", confirmationScore: 40 }),
  personalRelevance: personalRelevance({ relevanceClass: "MARKET_WIDE" }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 42, band: "WATCHING", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 30, band: "LOW", reasonCodes: ["fixture"] },
    action: "MONITOR",
  }),
});

export const DISCOVERY_SCENARIO: PreviewScenario = { key: "A", label: "Discovery origin (NVDA)", record: SCENARIO_A_DISCOVERY };
export const OWNED_CONCENTRATED_SCENARIO: PreviewScenario = { key: "B", label: "Owned / concentrated (BTC)", record: SCENARIO_B_OWNED_CONCENTRATED };
export const WEAKENING_SCENARIO: PreviewScenario = { key: "C", label: "Weakening (TSLA)", record: SCENARIO_C_WEAKENING };
export const CAUSE_UNKNOWN_SCENARIO: PreviewScenario = { key: "D", label: "Cause unknown (MSFT)", record: SCENARIO_D_CAUSE_UNKNOWN };
export const RISK_MISMATCH_SCENARIO: PreviewScenario = { key: "E", label: "Risk mismatch (DOGE)", record: SCENARIO_E_RISK_MISMATCH };
export const TRANSITION_SCENARIO: PreviewScenario = { key: "F", label: "Real transition (SMCI)", record: SCENARIO_F_TRANSITION };
export const INVALIDATED_SCENARIO: PreviewScenario = { key: "G", label: "Invalidated (SPCX)", record: SCENARIO_G_INVALIDATED };
export const WATCHING_SCENARIO: PreviewScenario = { key: "H", label: "Market-wide watching (AMD)", record: SCENARIO_H_WATCHING };

export const RADAR_CARD_SCENARIOS: PreviewScenario[] = [
  DISCOVERY_SCENARIO,
  OWNED_CONCENTRATED_SCENARIO,
  WEAKENING_SCENARIO,
  CAUSE_UNKNOWN_SCENARIO,
  RISK_MISMATCH_SCENARIO,
];

export const WHILE_YOU_WERE_AWAY_SCENARIOS: PreviewScenario[] = [TRANSITION_SCENARIO, INVALIDATED_SCENARIO];

export const WAVJOR_IS_WATCHING_SCENARIOS: PreviewScenario[] = [WATCHING_SCENARIO];
