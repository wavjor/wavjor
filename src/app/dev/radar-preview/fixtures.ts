import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { CauseDriver, CauseSnapshot } from "@/features/cause-attribution/types";
import { buildDeployableCapitalContext } from "@/features/deployable-capital/builder";
import type { ThesisSnapshot } from "@/features/thesis-lifecycle/types";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionGuidanceAssessment, SetupQualityAssessment } from "@/features/decision-guidance/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { buildHumanActionDecision } from "@/features/human-action-engine/builder";
import { buildHumanActionPresentation } from "@/features/human-action-engine/presentation";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type {
  HumanActionInput,
  HumanActionPersonalContext,
  HumanActionThesisContext,
  PositionContext,
} from "@/features/human-action-engine/types";
import type { IntelligenceFinding } from "@/components/dashboard/intelligence-types";
import type {
  BackgroundIntelligenceItem,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";
import { UNAVAILABLE_MONITORING_STATUS } from "@/features/background-intelligence/types";
import { computeEvidenceCoverage } from "@/features/evidence-engine/coverage";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { computeThesisHealth, toThesisHealthSnapshot } from "@/features/evidence-engine/thesis-health";
import type { EvidenceBundle, EvidenceItem } from "@/features/evidence-engine/types";
import type { ThesisHealthComparisonInput } from "@/features/evidence-engine/health-types";
import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import { composeDashboardToday } from "@/components/dashboard/today-composer";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";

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

/**
 * Dashboard V2 consolidation — a hand-built legacy-style Signal Engine item
 * for the SAME symbol as `TRANSITION_SCENARIO` (SMCI), sharing its generic
 * "improving outlook" wording. Piped through the real
 * `dedupeCrossEngineBySymbol()` alongside the SMCI radar item in `page.tsx`
 * to prove the richer V2 transition card wins and the legacy duplicate is
 * suppressed — not two rows describing the same real-world move.
 */
export const LEGACY_DUPLICATE_SIGNAL_ITEM: BackgroundIntelligenceItem = {
  id: "signal:preview:SMCI-legacy-duplicate",
  sourceEngine: "signal",
  symbol: "SMCI",
  title: "SMCI: improving outlook",
  summary: "Strong strength signal — Wavjor's current consideration: monitor.",
  whyItMatters: "SMCI is on your watchlist. Wavjor detected a change in an asset you follow.",
  attentionClass: "NOTABLE",
  lifecycle: "STRENGTHENING",
  novelty: "MATERIAL_CHANGE",
  isNewSinceLastView: true,
  isNewSinceLastVisit: true,
  confidenceLabel: "HIGH",
  trustCaveat: null,
  isSimulated: false,
  provenance: "LIVE",
  observedAt: FIXTURE_TIME,
  firstSeenAt: FIXTURE_TIME,
  lastSeenAt: FIXTURE_TIME,
  href: "/assets/SMCI",
  thesisState: null,
  previousThesisState: null,
  causeClassification: null,
  relevanceClass: null,
  riskAlignment: null,
  decisionAction: null,
  setupQualityBand: null,
};

/**
 * "What Matters to You Today" — hand-built `IntelligenceFinding`s (the
 * Brain's real UI-facing shape) rather than a fixture `WavjorIntelligenceContext`
 * routed through `buildWhatMattersFindings()`, since assembling a full Brain
 * context here would pull in the Intelligence Engine's own I/O boundary.
 * Piped straight into the real `IntelligenceSurface` component, matching the
 * exact category mix (`PORTFOLIO RISK` + `MARKET` + `OPPORTUNITY`) the
 * production ranking logic already proves can fill all 3 slots together
 * (`intelligence-surface-helpers.test.ts`) — never a fixed risk/stress/
 * performance layout.
 */
const NO_MEMORY_PREVIEW = { badges: [], prominence: 0, occurrenceCount: null };
const NOT_ELIGIBLE_REASONING_PREVIEW = {
  available: false,
  status: "NOT_ELIGIBLE" as const,
  mode: null,
  confidenceTier: null,
};

export const WHAT_MATTERS_SCENARIOS: IntelligenceFinding[] = [
  {
    id: "preview:what-matters:concentration",
    kind: "risk-pattern",
    category: "PORTFOLIO RISK",
    findingKind: "compound",
    title: "Portfolio",
    badge: "HIGH",
    badgeTone: "loss",
    description: "BTC is 42% of your portfolio — concentration risk is elevated.",
    detail:
      "Two reinforcing signals: BTC's position weight and its recent volatility both point the same direction.",
    reasons: ["BTC is 42% of total portfolio value", "Volatility has increased over the last 5 days"],
    evidence: [],
    weightPercent: 42,
    href: "/portfolio",
    confidence: 82,
    signalCount: 2,
    conflict: null,
    whySurfaced: "Wavjor flags concentration above 35% of portfolio value as worth reviewing.",
    researchEligible: false,
    memory: NO_MEMORY_PREVIEW,
    reasoning: NOT_ELIGIBLE_REASONING_PREVIEW,
  },
  {
    id: "preview:what-matters:market",
    kind: "market-shift",
    category: "MARKET",
    findingKind: "story",
    title: "Market",
    badge: "MEDIUM",
    badgeTone: "neutral",
    description: "Tech-sector momentum has strengthened over the past week.",
    detail: "Broad-based strength across large-cap technology names, not isolated to one holding.",
    reasons: ["Sector-wide 5-day relative strength is positive"],
    evidence: [],
    weightPercent: null,
    href: null,
    confidence: 64,
    signalCount: 1,
    conflict: null,
    whySurfaced: "A sector-wide shift large enough to affect several of your holdings at once.",
    researchEligible: false,
    memory: NO_MEMORY_PREVIEW,
    reasoning: NOT_ELIGIBLE_REASONING_PREVIEW,
  },
  {
    id: "preview:what-matters:opportunity",
    kind: "opportunity",
    category: "OPPORTUNITY",
    findingKind: "story",
    title: "NVDA",
    badge: "MEDIUM",
    badgeTone: "gain",
    description: "NVDA matches a setup Wavjor has flagged as a potential opportunity.",
    detail: "You don't currently own or watch NVDA — this is a broader market discovery.",
    reasons: ["Momentum and relative strength are both positive", "No verified catalyst yet"],
    evidence: [],
    weightPercent: null,
    href: "/assets/NVDA",
    confidence: 61,
    signalCount: 2,
    conflict: null,
    whySurfaced: "A high-confidence discovery-origin opportunity outside your current holdings.",
    researchEligible: true,
    memory: NO_MEMORY_PREVIEW,
    reasoning: NOT_ELIGIBLE_REASONING_PREVIEW,
  },
];

// ---------------------------------------------------------------------------
// Today's Brief — Dashboard V2 consolidation. Five scenarios exercising
// `buildDailyBrief()`'s real selection/ranking/state logic end to end.
// ---------------------------------------------------------------------------

/** A second discovery-origin broader opportunity, distinct from `SCENARIO_A_DISCOVERY` (NVDA) — used only by the Daily Brief scenarios below to demonstrate multiple new opportunities in one day. */
const DAILY_BRIEF_DISCOVERY_PLTR = baseRecord({
  primarySymbol: "PLTR",
  direction: "POSITIVE",
  relevance: { tier: "OPPORTUNITY", personalImpact: 58, reasons: ["fixture"] },
  severity: { score: 50, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    confidenceScore: 62,
    supportingDrivers: [driver({ driverType: "MOMENTUM" })],
  }),
  thesis: thesisSnapshot({ state: "EARLY_SETUP", previousState: null, confirmationScore: 50 }),
  personalRelevance: personalRelevance({ relevanceClass: "BROADER_OPPORTUNITY" }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 62, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 48, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "INVESTIGATE",
  }),
});

/** A third discovery-origin broader opportunity, distinct from NVDA/PLTR. */
const DAILY_BRIEF_DISCOVERY_SOFI = baseRecord({
  primarySymbol: "SOFI",
  direction: "POSITIVE",
  relevance: { tier: "OPPORTUNITY", personalImpact: 45, reasons: ["fixture"] },
  severity: { score: 38, band: "NORMAL", components: ["fixture"] },
  cause: causeSnapshot({ classification: "CAUSE_UNKNOWN", supportingDrivers: [driver({ driverType: "VOLUME" })] }),
  thesis: thesisSnapshot({ state: "EARLY_SETUP", previousState: null, confirmationScore: 44 }),
  personalRelevance: personalRelevance({ relevanceClass: "BROADER_OPPORTUNITY" }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 45, band: "EARLY_SETUP", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 35, band: "LOW", reasonCodes: ["fixture"] },
    action: "WAIT_FOR_CONFIRMATION",
  }),
});

export type DailyBriefScenario = {
  key: string;
  label: string;
  whatMattersFindings: IntelligenceFinding[];
  whileYouWereAwayRecords: RadarSituationRecord[];
  radarHighlightRecords: RadarSituationRecord[];
  hasAnyBackgroundHistory: boolean;
  unavailable: boolean;
  monitoringStatus: BackgroundMonitoringStatus | null;
};

const DAILY_BRIEF_HEALTHY_STATUS: BackgroundMonitoringStatus = {
  status: "HEALTHY",
  lastCheckedAt: FIXTURE_TIME,
  monitoredAssetCount: 12,
  coverage: { marketData: "AVAILABLE", fundamentals: "AVAILABLE", newsEvents: "LIMITED" },
  hasReliableFindings: true,
};

/** A. Busy day — owned concentration risk, two strengthening theses, three new broader opportunities. */
export const DAILY_BRIEF_BUSY_DAY: DailyBriefScenario = {
  key: "A",
  label: "Busy day",
  whatMattersFindings: [WHAT_MATTERS_SCENARIOS[0]],
  whileYouWereAwayRecords: [SCENARIO_B_OWNED_CONCENTRATED, SCENARIO_F_TRANSITION],
  radarHighlightRecords: [SCENARIO_A_DISCOVERY, DAILY_BRIEF_DISCOVERY_PLTR, DAILY_BRIEF_DISCOVERY_SOFI],
  hasAnyBackgroundHistory: true,
  unavailable: false,
  monitoringStatus: DAILY_BRIEF_HEALTHY_STATUS,
};

/** B. Quiet day — no material transitions, stable portfolio, nothing rises above the bar. */
export const DAILY_BRIEF_QUIET_DAY: DailyBriefScenario = {
  key: "B",
  label: "Quiet day",
  whatMattersFindings: [],
  whileYouWereAwayRecords: [],
  radarHighlightRecords: [],
  hasAnyBackgroundHistory: true,
  unavailable: false,
  monitoringStatus: DAILY_BRIEF_HEALTHY_STATUS,
};

/** C. Risk day — a weakening owned position plus a concentration issue. */
export const DAILY_BRIEF_RISK_DAY: DailyBriefScenario = {
  key: "C",
  label: "Risk day",
  whatMattersFindings: [WHAT_MATTERS_SCENARIOS[0]],
  whileYouWereAwayRecords: [SCENARIO_C_WEAKENING],
  radarHighlightRecords: [],
  hasAnyBackgroundHistory: true,
  unavailable: false,
  monitoringStatus: DAILY_BRIEF_HEALTHY_STATUS,
};

/** D. Discovery day — no portfolio issue, several broader opportunities. */
export const DAILY_BRIEF_DISCOVERY_DAY: DailyBriefScenario = {
  key: "D",
  label: "Discovery day",
  whatMattersFindings: [],
  whileYouWereAwayRecords: [],
  radarHighlightRecords: [SCENARIO_A_DISCOVERY, DAILY_BRIEF_DISCOVERY_PLTR, DAILY_BRIEF_DISCOVERY_SOFI],
  hasAnyBackgroundHistory: true,
  unavailable: false,
  monitoringStatus: DAILY_BRIEF_HEALTHY_STATUS,
};

/** E. No data — the honest unavailable state, never dressed up as a quiet market. */
export const DAILY_BRIEF_NO_DATA: DailyBriefScenario = {
  key: "E",
  label: "No data",
  whatMattersFindings: [],
  whileYouWereAwayRecords: [],
  radarHighlightRecords: [],
  hasAnyBackgroundHistory: false,
  unavailable: true,
  monitoringStatus: UNAVAILABLE_MONITORING_STATUS,
};

export const DAILY_BRIEF_SCENARIOS: DailyBriefScenario[] = [
  DAILY_BRIEF_BUSY_DAY,
  DAILY_BRIEF_QUIET_DAY,
  DAILY_BRIEF_RISK_DAY,
  DAILY_BRIEF_DISCOVERY_DAY,
  DAILY_BRIEF_NO_DATA,
];

// ---------------------------------------------------------------------------
// Opportunities Page V1 — Phase 36. Every scenario below reuses the SAME
// hand-built `RadarSituationRecord`s the Radar/While Away/Watching preview
// sections already use — never a second set of fixture semantics.
// ---------------------------------------------------------------------------

export type OpportunitiesScenario = {
  key: string;
  label: string;
  featured: RadarSituationRecord | null;
  records: RadarSituationRecord[];
  isFiltered: boolean;
};

/** A. Featured — a real, fresh, HIGH_QUALITY+ broader opportunity (NVDA already qualifies: Setup 78/HIGH_QUALITY, fresh, not simulated). */
export const OPPORTUNITIES_FEATURED: OpportunitiesScenario = {
  key: "A",
  label: "Featured high-quality broader opportunity",
  featured: SCENARIO_A_DISCOVERY,
  records: [SCENARIO_A_DISCOVERY, OWNED_CONCENTRATED_SCENARIO.record, CAUSE_UNKNOWN_SCENARIO.record],
  isFiltered: false,
};

/** B. Multiple active opportunities across owned/watchlist/broader relevance — no featured slot forced. */
export const OPPORTUNITIES_MULTIPLE: OpportunitiesScenario = {
  key: "B",
  label: "Multiple active opportunities",
  featured: null,
  records: [
    OWNED_CONCENTRATED_SCENARIO.record,
    CAUSE_UNKNOWN_SCENARIO.record,
    DAILY_BRIEF_DISCOVERY_PLTR,
    DAILY_BRIEF_DISCOVERY_SOFI,
    WATCHING_SCENARIO.record,
  ],
  isFiltered: false,
};

/** C. Directly-owned opportunity (BTC — concentrated holding). */
export const OPPORTUNITIES_OWNED: OpportunitiesScenario = {
  key: "C",
  label: "Directly-owned opportunity (BTC)",
  featured: null,
  records: [OWNED_CONCENTRATED_SCENARIO.record],
  isFiltered: false,
};

/** D. Risk mismatch — a high-quality setup not aligned with the user's risk profile, visible not hidden. */
export const OPPORTUNITIES_RISK_MISMATCH: OpportunitiesScenario = {
  key: "D",
  label: "Risk mismatch (DOGE)",
  featured: null,
  records: [RISK_MISMATCH_SCENARIO.record],
  isFiltered: false,
};

/** E. Cause Unknown — honest, non-suppressed. */
export const OPPORTUNITIES_CAUSE_UNKNOWN: OpportunitiesScenario = {
  key: "E",
  label: "Cause unknown (MSFT)",
  featured: null,
  records: [CAUSE_UNKNOWN_SCENARIO.record],
  isFiltered: false,
};

/** F. Weakening holding (TSLA — owned, thesis weakening). */
export const OPPORTUNITIES_WEAKENING: OpportunitiesScenario = {
  key: "F",
  label: "Weakening holding (TSLA)",
  featured: null,
  records: [WEAKENING_SCENARIO.record],
  isFiltered: false,
};

/** G. Empty results — genuinely nothing currently qualifies. */
export const OPPORTUNITIES_EMPTY: OpportunitiesScenario = {
  key: "G",
  label: "Empty results",
  featured: null,
  records: [],
  isFiltered: false,
};

/** H. Filtered zero-state — the user's filters produced zero matches (distinct copy from a genuinely empty feed). */
export const OPPORTUNITIES_FILTERED_ZERO: OpportunitiesScenario = {
  key: "H",
  label: "Filtered zero-state",
  featured: null,
  records: [],
  isFiltered: true,
};

/**
 * Opportunities Quality/UX V1 — "FINAL PRODUCT TEST" fixture, mirroring the
 * exact production observation that motivated this pass: two strong,
 * Confirmed, directly-owned setups (SPCX/TSLA, 96/93) alongside four
 * near-identical low-evidence Early Setup broader opportunities
 * (CRWV/DFSC/BQ/BTTC, all 40/44, all Cause Unknown, all "Wait for
 * confirmation"). Before this pass, all six rendered as visually equal
 * "Best Opportunities Right Now" cards. This scenario is the visual proof
 * that SPCX becomes Featured (and is NOT repeated below), TSLA joins it in
 * Best Opportunities, and the four near-identical weak setups collapse into
 * a single compact, honestly-labeled Early Signals section instead of
 * dominating the page.
 */
function strongOwnedRecord(symbol: string): RadarSituationRecord {
  return baseRecord({
    primarySymbol: symbol,
    direction: "POSITIVE",
    relevance: { tier: "OWNED", personalImpact: 90, reasons: ["fixture"] },
    severity: { score: 70, band: "IMPORTANT", components: ["fixture"] },
    cause: causeSnapshot({
      classification: "LIKELY_DRIVER",
      confidenceScore: 80,
      supportingDrivers: [driver({ driverType: "EARNINGS", isCatalystLike: true }), driver({ driverType: "MOMENTUM" })],
    }),
    thesis: thesisSnapshot({ state: "CONFIRMED", previousState: "CONFIRMING", confirmationScore: 90 }),
    personalRelevance: personalRelevance({
      relevanceClass: "DIRECTLY_AFFECTS_YOU",
      isHeld: true,
      portfolioWeightPercent: 12,
      riskAlignment: "ALIGNED",
    }),
    decisionGuidance: decisionGuidance({
      setupQuality: { score: 96, band: "EXCEPTIONAL", hardGateApplied: false, reasonCodes: ["fixture"] },
      actionConfidence: { score: 93, band: "HIGH", reasonCodes: ["fixture"] },
      action: "MONITOR",
    }),
  });
}

function weakBroaderRecord(symbol: string): RadarSituationRecord {
  return baseRecord({
    primarySymbol: symbol,
    direction: "POSITIVE",
    relevance: { tier: "OPPORTUNITY", personalImpact: 35, reasons: ["fixture"] },
    severity: { score: 25, band: "NORMAL", components: ["fixture"] },
    cause: causeSnapshot({ classification: "CAUSE_UNKNOWN", supportingDrivers: [driver({ driverType: "MOMENTUM" })] }),
    thesis: thesisSnapshot({ state: "EARLY_SETUP", previousState: null, confirmationScore: 38 }),
    personalRelevance: personalRelevance({ relevanceClass: "BROADER_OPPORTUNITY" }),
    decisionGuidance: decisionGuidance({
      setupQuality: { score: 40, band: "EARLY_SETUP", hardGateApplied: false, reasonCodes: ["fixture"] },
      actionConfidence: { score: 44, band: "MODERATE", reasonCodes: ["fixture"] },
      action: "WAIT_FOR_CONFIRMATION",
    }),
  });
}

export const OPPORTUNITIES_QUALITY_MIX: OpportunitiesScenario = {
  key: "I",
  label: "Production quality mix — 2 strong + 4 near-identical weak",
  featured: strongOwnedRecord("SPCX"),
  records: [
    strongOwnedRecord("SPCX"),
    strongOwnedRecord("TSLA"),
    weakBroaderRecord("CRWV"),
    weakBroaderRecord("DFSC"),
    weakBroaderRecord("BQ"),
    weakBroaderRecord("BTTC"),
  ],
  isFiltered: false,
};

export const OPPORTUNITIES_SCENARIOS: OpportunitiesScenario[] = [
  OPPORTUNITIES_FEATURED,
  OPPORTUNITIES_MULTIPLE,
  OPPORTUNITIES_OWNED,
  OPPORTUNITIES_RISK_MISMATCH,
  OPPORTUNITIES_CAUSE_UNKNOWN,
  OPPORTUNITIES_WEAKENING,
  OPPORTUNITIES_EMPTY,
  OPPORTUNITIES_FILTERED_ZERO,
  OPPORTUNITIES_QUALITY_MIX,
];

// ---------------------------------------------------------------------------
// Evidence Engine V2.1 — reuses this file's own `driver()`/`causeSnapshot()`/
// `personalRelevance()` builders (never `evidence-engine/test-fixtures.ts`,
// which is documented "never imported by production code"). `page.tsx` pipes
// these through the real `collectEvidence()`/`buildEvidencePresentation()`
// functions — no second, hand-rolled presentation logic lives here.
// ---------------------------------------------------------------------------

export type EvidenceScenario = {
  key: string;
  label: string;
  assetSymbol: string;
  causeSnapshot: CauseSnapshot | null;
  personalRelevance: PersonalRelevanceAssessment | null;
};

export const EVIDENCE_MOMENTUM_ONLY_SCENARIO: EvidenceScenario = {
  key: "A",
  label: "Momentum only, one family (ARX — weak case)",
  assetSymbol: "ARX",
  causeSnapshot: causeSnapshot({
    classification: "CONTRIBUTING_FACTORS",
    primaryDriver: driver({ driverType: "MOMENTUM", supportScore: 35, rawMetricValue: 3.1 }),
  }),
  personalRelevance: null,
};

export const EVIDENCE_MULTI_FAMILY_SCENARIO: EvidenceScenario = {
  key: "B",
  label: "Multi-family confirmation (NVDA — strong case)",
  assetSymbol: "NVDA",
  causeSnapshot: causeSnapshot({
    classification: "CONFIRMED_CATALYST",
    primaryDriver: driver({
      driverType: "EARNINGS",
      isCatalystLike: true,
      supportScore: 88,
      headline: "NVIDIA beats on revenue and raises full-year guidance",
      sourceName: "FMP news",
    }),
    supportingDrivers: [
      driver({ driverType: "MOMENTUM", evidenceRefId: "ev-nvda-momentum", supportScore: 82, rawMetricValue: 9.6 }),
      driver({ driverType: "VOLUME", evidenceRefId: "ev-nvda-volume", supportScore: 75, rawMetricValue: 62 }),
      driver({
        driverType: "RELATIVE_STRENGTH",
        evidenceRefId: "ev-nvda-rs",
        supportScore: 70,
        rawMetricValue: 6.2,
        benchmarkSymbol: "SPY",
      }),
    ],
  }),
  personalRelevance: personalRelevance({
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: true,
    portfolioWeightPercent: 18,
    riskAlignment: "ALIGNED",
    horizonAlignment: "ALIGNED",
  }),
};

export const EVIDENCE_MIXED_CONTRADICTORY_SCENARIO: EvidenceScenario = {
  key: "C",
  label: "Mixed / contradictory evidence (TSLA)",
  assetSymbol: "TSLA",
  causeSnapshot: causeSnapshot({
    classification: "LIKELY_DRIVER",
    primaryDriver: driver({ driverType: "MOMENTUM", evidenceRefId: "ev-tsla-momentum", supportScore: 68, rawMetricValue: 5.4 }),
    supportingDrivers: [
      driver({ driverType: "SECTOR_MOVE", evidenceRefId: "ev-tsla-sector", supportScore: 55, rawMetricValue: 2.1 }),
    ],
    contradictingEvidence: [
      { evidenceRefId: "ev-tsla-volume-div", driverType: "VOLUME", direction: "NEGATIVE", reasonCode: "contradicting:volume-divergence" },
    ],
  }),
  personalRelevance: personalRelevance({
    relevanceClass: "RELEVANT_TO_YOU",
    isHeld: true,
    portfolioWeightPercent: 32,
    riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
    horizonAlignment: "ALIGNED",
  }),
};

export const EVIDENCE_ENGINE_SCENARIOS: EvidenceScenario[] = [
  EVIDENCE_MOMENTUM_ONLY_SCENARIO,
  EVIDENCE_MULTI_FAMILY_SCENARIO,
  EVIDENCE_MIXED_CONTRADICTORY_SCENARIO,
];

// ---------------------------------------------------------------------------
// Evidence Engine V2.2 — Agreement / Contradiction Severity / Thesis Health.
// `CauseContradiction` carries no magnitude (a real V2.1 pipeline limit,
// documented in its own adapter), so a handful of these scenarios (4/6) need
// family-level control the CauseSnapshot path can't express. Hand-built
// `EvidenceItem`/`EvidenceBundle` values, same discipline as this file's own
// `driver()`/`causeSnapshot()` — real type contracts, hardcoded literals,
// never `evidence-engine/test-fixtures.ts`. Every number below was verified
// against the real `computeThesisHealth()` output, not hand-guessed.
// ---------------------------------------------------------------------------

function evidenceItem(overrides: Partial<EvidenceItem>): EvidenceItem {
  return {
    id: `evidence:preview:${overrides.family}:${Math.random().toString(36).slice(2)}`,
    family: "PRICE_MOMENTUM",
    kind: "preview",
    scope: "ASSET",
    assetSymbol: "PREVIEW",
    direction: "SUPPORTIVE",
    strength: { score: 70, band: "STRONG" },
    reliability: "HIGH",
    freshness: "FRESH",
    observedAt: FIXTURE_TIME,
    source: { type: "MARKET_DATA", name: "preview fixture", refId: null, url: null },
    provenance: "LIVE",
    isSimulated: false,
    title: "Preview evidence",
    summary: "Preview evidence.",
    rawMetric: null,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: {},
    ...overrides,
  };
}

function evidenceBundle(items: EvidenceItem[]): EvidenceBundle {
  return {
    assetSymbol: "PREVIEW",
    asOf: FIXTURE_TIME,
    items,
    coverage: computeEvidenceCoverage(items),
    provenanceSummary: { liveCount: items.length, simulatedCount: 0, totalCount: items.length },
    version: 1,
  };
}

export type ThesisHealthScenario = {
  key: string;
  label: string;
  horizon: ThesisHorizon;
  currentItems: EvidenceItem[];
  previous: ThesisHealthComparisonInput | null;
};

function healthComparisonInput(items: EvidenceItem[], horizon: ThesisHorizon): ThesisHealthComparisonInput {
  const bundle = evidenceBundle(items);
  const health = computeThesisHealth(bundle, horizon, null);
  return { snapshot: toThesisHealthSnapshot(health, bundle), familyStates: computeFamilyStates(items) };
}

const S1_PREV: EvidenceItem[] = [
  evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } }),
];
export const HEALTH_IMPROVING_SCENARIO: ThesisHealthScenario = {
  key: "1",
  label: "Improving — new families confirm the move",
  horizon: "SWING",
  currentItems: [
    evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } }),
    evidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    evidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    evidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
  ],
  previous: healthComparisonInput(S1_PREV, "SWING"),
};

const S2_T0: EvidenceItem[] = [
  evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
  evidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
  evidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
  evidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 70, band: "STRONG" } }),
  evidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 75, band: "STRONG" } }),
];
export const HEALTH_STRONG_WEAKENING_SCENARIO: ThesisHealthScenario = {
  key: "2",
  label: "Strong, but weakening — volume confirmation is fading",
  horizon: "SWING",
  currentItems: [
    evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
    evidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    evidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 70, band: "STRONG" } }),
    evidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 75, band: "STRONG" } }),
    evidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" } }),
    evidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 50, band: "MODERATE" } }),
  ],
  previous: healthComparisonInput(S2_T0, "SWING"),
};

const S3_PREV: EvidenceItem[] = [
  evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } }),
  evidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" } }),
];
export const HEALTH_FRAGILE_WEAKENING_SCENARIO: ThesisHealthScenario = {
  key: "3",
  label: "Fragile and weakening — momentum fading, sector turned negative",
  horizon: "SWING",
  currentItems: [
    evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 45, band: "MODERATE" } }),
    evidenceItem({ family: "SECTOR_PEER", direction: "CONTRADICTORY", strength: { score: 35, band: "MODERATE" } }),
  ],
  previous: healthComparisonInput(S3_PREV, "SWING"),
};

export const HEALTH_INVALIDATING_SCENARIO: ThesisHealthScenario = {
  key: "4",
  label: "Invalidating — momentum, volume, and relative strength all reversed",
  horizon: "SWING",
  currentItems: [
    evidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 90, band: "VERY_STRONG" } }),
    evidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 85, band: "VERY_STRONG" } }),
    evidenceItem({ family: "RELATIVE_STRENGTH", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
  ],
  previous: null,
};

export const HEALTH_LOW_COVERAGE_ALIGNED_SCENARIO: ThesisHealthScenario = {
  key: "5",
  label: "Low coverage, but what we have agrees",
  horizon: "LONG_TERM",
  currentItems: [
    evidenceItem({ family: "FUNDAMENTAL", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" }, assetSymbol: "PREVIEW" }),
  ],
  previous: null,
};

export const HEALTH_HIGH_COVERAGE_MIXED_SCENARIO: ThesisHealthScenario = {
  key: "6",
  label: "High coverage, but families disagree",
  horizon: "UNKNOWN",
  currentItems: [
    evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    evidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 75, band: "STRONG" } }),
    evidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 70, band: "STRONG" } }),
    evidenceItem({ family: "RELATIVE_STRENGTH", direction: "CONTRADICTORY", strength: { score: 70, band: "STRONG" } }),
    evidenceItem({ family: "MACRO", direction: "CONTRADICTORY", strength: { score: 60, band: "STRONG" } }),
    evidenceItem({ family: "MARKET_REGIME", direction: "CONTRADICTORY", strength: { score: 60, band: "STRONG" } }),
  ],
  previous: null,
};

export const THESIS_HEALTH_SCENARIOS: ThesisHealthScenario[] = [
  HEALTH_IMPROVING_SCENARIO,
  HEALTH_STRONG_WEAKENING_SCENARIO,
  HEALTH_FRAGILE_WEAKENING_SCENARIO,
  HEALTH_INVALIDATING_SCENARIO,
  HEALTH_LOW_COVERAGE_ALIGNED_SCENARIO,
  HEALTH_HIGH_COVERAGE_MIXED_SCENARIO,
];

// ---------------------------------------------------------------------------
// Decision Guidance V2 — Human Action Engine (SHADOW MODE). Reuses the exact
// `EvidenceItem` compositions already verified above for the matching
// `ThesisHealthScenario`s (`S1_PREV`/`HEALTH_IMPROVING_SCENARIO`, `S3_PREV`/
// `HEALTH_FRAGILE_WEAKENING_SCENARIO`, `HEALTH_INVALIDATING_SCENARIO`) rather
// than re-deriving a fourth parallel set of "strong"/"weak" fixtures —
// `computeThesisHealth()` runs for real on each, `buildHumanActionDecision()`
// then runs for real on top. Zero provider calls.
// ---------------------------------------------------------------------------

function setupQuality(overrides: Partial<SetupQualityAssessment> = {}): SetupQualityAssessment {
  return { score: 85, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [], ...overrides };
}

function decisionProfile(overrides: Partial<DecisionUserProfile> = {}): DecisionUserProfile {
  return {
    effectiveRiskProfile: "BALANCED",
    horizon: "SWING",
    activityStyle: "BALANCED_ACTIVITY",
    lossTolerance: "TOL_10",
    profitProtectionStyle: "BALANCED",
    concentrationTolerance: "MODERATE",
    capitalContext: { investableCapitalRange: null, monthlyContributionRange: null },
    deployableCapitalContext: buildDeployableCapitalContext(
      { amount: 5000, totalCash: null, reservedCash: null, currency: null, updatedAt: FIXTURE_TIME },
      FIXTURE_TIME,
    ),
    liquidityConstraint: null,
    assetPreferences: { preferred: [], excluded: [] },
    profileConfidence: "HIGH",
    decisionReady: true,
    ...overrides,
  };
}

function humanActionPersonal(overrides: Partial<HumanActionPersonalContext> = {}): HumanActionPersonalContext {
  return {
    personalRelevance: personalRelevance({ relevanceClass: "DIRECTLY_AFFECTS_YOU" }),
    decisionProfile: decisionProfile(),
    hasDeployableCapital: true,
    assetExcluded: false,
    ...overrides,
  };
}

function positionContext(overrides: Partial<PositionContext> = {}): PositionContext {
  return {
    quantity: 10,
    averageCost: 100,
    costBasisEstimated: false,
    currentPrice: 106,
    positionValue: 1060,
    portfolioWeightPercent: 8,
    unrealizedPLPercent: 6,
    unrealizedPLAbsolute: 60,
    holdingAgeDays: 30,
    ...overrides,
  };
}

function thesisContextFrom(
  currentItems: EvidenceItem[],
  previous: ThesisHealthComparisonInput | null,
  overrides: Partial<Omit<HumanActionThesisContext, "health">> = {},
): HumanActionThesisContext {
  const bundle = evidenceBundle(currentItems);
  return {
    health: computeThesisHealth(bundle, "SWING", previous),
    thesisLifecycleState: "CONFIRMED",
    causeClassification: "CONFIRMED_CATALYST",
    setupQuality: setupQuality(),
    technicalActionConfidenceBand: "HIGH",
    ...overrides,
  };
}

export type HumanActionScenario = {
  key: string;
  label: string;
  input: HumanActionInput;
};

const s1PrevInput = healthComparisonInput(S1_PREV, "SWING");
const s3PrevInput = healthComparisonInput(S3_PREV, "SWING");

const CONSIDER_BUYING_SCENARIO: HumanActionScenario = {
  key: "A",
  label: "Consider buying — unowned, strong confirmed multi-evidence setup",
  input: {
    assetSymbol: "NVDA",
    now: FIXTURE_TIME,
    isHeld: false,
    thesisContext: thesisContextFrom(HEALTH_IMPROVING_SCENARIO.currentItems, null, {
      setupQuality: setupQuality({ score: 91, band: "EXCEPTIONAL" }),
    }),
    personalContext: humanActionPersonal(),
    position: null,
    technicalGuidance: "INVESTIGATE",
    previous: null,
  },
};

const WAIT_SCENARIO: HumanActionScenario = {
  key: "B",
  label: "Wait — unowned, weak early setup (ARX-style)",
  input: {
    assetSymbol: "ARX",
    now: FIXTURE_TIME,
    isHeld: false,
    thesisContext: thesisContextFrom(
      [evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 35, band: "WEAK" } })],
      null,
      { setupQuality: setupQuality({ score: 40, band: "EARLY_SETUP" }), technicalActionConfidenceBand: "MODERATE", thesisLifecycleState: "EARLY_SETUP", causeClassification: "CAUSE_UNKNOWN" },
    ),
    personalContext: humanActionPersonal(),
    position: null,
    technicalGuidance: "WAIT_FOR_CONFIRMATION",
    previous: null,
  },
};

const HOLD_SCENARIO: HumanActionScenario = {
  key: "C",
  label: "Hold — owned, healthy stable thesis",
  input: {
    assetSymbol: "TSLA",
    now: FIXTURE_TIME,
    isHeld: true,
    thesisContext: thesisContextFrom(
      [
        evidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } }),
        evidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" } }),
      ],
      null,
    ),
    personalContext: humanActionPersonal({ personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 8, riskAlignment: "ALIGNED" }) }),
    position: positionContext({ unrealizedPLPercent: 6, portfolioWeightPercent: 8 }),
    technicalGuidance: "MONITOR",
    previous: null,
  },
};

const CONSIDER_ADDING_SCENARIO: HumanActionScenario = {
  key: "D",
  label: "Consider adding — owned, very strong and improving, room in position",
  input: {
    assetSymbol: "NVDA",
    now: FIXTURE_TIME,
    isHeld: true,
    thesisContext: thesisContextFrom(HEALTH_IMPROVING_SCENARIO.currentItems, s1PrevInput, {
      setupQuality: setupQuality({ score: 91, band: "EXCEPTIONAL" }),
    }),
    personalContext: humanActionPersonal({ personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }) }),
    position: positionContext({ unrealizedPLPercent: 2, portfolioWeightPercent: 5 }),
    technicalGuidance: "MONITOR",
    previous: null,
  },
};

const CONSIDER_REDUCING_SCENARIO: HumanActionScenario = {
  key: "E",
  label: "Consider reducing — owned, profitable but deteriorating (protect-early)",
  input: {
    assetSymbol: "NVDA",
    now: FIXTURE_TIME,
    isHeld: true,
    thesisContext: thesisContextFrom(HEALTH_FRAGILE_WEAKENING_SCENARIO.currentItems, s3PrevInput),
    personalContext: humanActionPersonal({
      decisionProfile: decisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }),
      personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 10, riskAlignment: "ALIGNED" }),
    }),
    position: positionContext({ unrealizedPLPercent: 7, portfolioWeightPercent: 10 }),
    technicalGuidance: "REVIEW_POSITION",
    previous: null,
  },
};

const CONSIDER_SELLING_SCENARIO: HumanActionScenario = {
  key: "F",
  label: "Consider selling — owned, invalidating thesis with critical contradiction",
  input: {
    assetSymbol: "NVDA",
    now: FIXTURE_TIME,
    isHeld: true,
    thesisContext: thesisContextFrom(HEALTH_INVALIDATING_SCENARIO.currentItems, null),
    personalContext: humanActionPersonal({ personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 9, riskAlignment: "ALIGNED" }) }),
    position: positionContext({ unrealizedPLPercent: 4, portfolioWeightPercent: 9 }),
    technicalGuidance: "REVIEW_RISK",
    previous: null,
  },
};

const STAY_AWAY_SCENARIO: HumanActionScenario = {
  key: "G",
  label: "Stay away — strong setup, severe risk mismatch",
  input: {
    assetSymbol: "DOGE",
    now: FIXTURE_TIME,
    isHeld: false,
    thesisContext: thesisContextFrom(HEALTH_IMPROVING_SCENARIO.currentItems, null),
    personalContext: humanActionPersonal({
      decisionProfile: decisionProfile({ effectiveRiskProfile: "CONSERVATIVE" }),
      personalRelevance: personalRelevance({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }),
    }),
    position: null,
    technicalGuidance: "REVIEW_RISK",
    previous: null,
  },
};

const NO_ACTION_NEEDED_SCENARIO: HumanActionScenario = {
  key: "H",
  label: "No action needed — nothing material, no real evidence yet",
  input: {
    assetSymbol: "MSFT",
    now: FIXTURE_TIME,
    isHeld: false,
    thesisContext: thesisContextFrom([], null, { thesisLifecycleState: null, causeClassification: "CAUSE_UNKNOWN", setupQuality: setupQuality({ score: 0, band: "IGNORE", hardGateApplied: true }), technicalActionConfidenceBand: "LOW" }),
    personalContext: humanActionPersonal(),
    position: null,
    technicalGuidance: "NO_ACTION",
    previous: null,
  },
};

const INCOMPLETE_PROFILE_SCENARIO: HumanActionScenario = {
  key: "I",
  label: "Incomplete profile — strong setup, but Wavjor doesn't know you yet",
  input: {
    assetSymbol: "NVDA",
    now: FIXTURE_TIME,
    isHeld: false,
    thesisContext: thesisContextFrom(HEALTH_IMPROVING_SCENARIO.currentItems, null, {
      setupQuality: setupQuality({ score: 91, band: "EXCEPTIONAL" }),
    }),
    personalContext: humanActionPersonal({ decisionProfile: decisionProfile({ decisionReady: false, profileConfidence: "LOW" }) }),
    position: null,
    technicalGuidance: "INVESTIGATE",
    previous: null,
  },
};

const COST_BASIS_UNKNOWN_SCENARIO: HumanActionScenario = {
  key: "J",
  label: "Cost basis unknown — owned, weakening thesis, no reliable P/L",
  input: {
    assetSymbol: "NVDA",
    now: FIXTURE_TIME,
    isHeld: true,
    thesisContext: thesisContextFrom(HEALTH_FRAGILE_WEAKENING_SCENARIO.currentItems, s3PrevInput),
    personalContext: humanActionPersonal({ personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 10, riskAlignment: "ALIGNED" }) }),
    position: positionContext({ averageCost: null, costBasisEstimated: true, unrealizedPLPercent: null, unrealizedPLAbsolute: null, portfolioWeightPercent: 10 }),
    technicalGuidance: "REVIEW_POSITION",
    previous: null,
  },
};

// ---------------------------------------------------------------------------
// Cash / Deployable Capital V1 Phase 57 — capital-aware Human Action
// scenarios. Reuses the EXACT same thesis/setup fixtures as
// `CONSIDER_BUYING_SCENARIO`/`CONSIDER_ADDING_SCENARIO`/
// `CONSIDER_SELLING_SCENARIO` above (real `buildHumanActionDecision()`,
// never a second implementation) — only `personalContext`'s capital fields
// vary, isolating exactly what capital feasibility changes.
// ---------------------------------------------------------------------------

const BUY_WITH_CAPITAL_SCENARIO: HumanActionScenario = {
  key: "K",
  label: "Cash V1 A — Consider buying + $5,000 known deployable capital (no position-sizing output)",
  input: {
    ...CONSIDER_BUYING_SCENARIO.input,
    personalContext: humanActionPersonal({ hasDeployableCapital: true }),
  },
};

const BUY_ZERO_CAPITAL_SCENARIO: HumanActionScenario = {
  key: "L",
  label: "Cash V1 B — Strong setup + $0 explicit deployable capital -> blocked, not a weak-setup message",
  input: {
    ...CONSIDER_BUYING_SCENARIO.input,
    personalContext: humanActionPersonal({ hasDeployableCapital: false }),
  },
};

const BUY_UNKNOWN_CAPITAL_SCENARIO: HumanActionScenario = {
  key: "M",
  label: "Cash V1 C — Strong setup + capital unknown -> still Consider Buying, with an honest capital caution",
  input: {
    ...CONSIDER_BUYING_SCENARIO.input,
    personalContext: humanActionPersonal({ hasDeployableCapital: null, deployableCapitalContext: null }),
  },
};

const ADD_WITH_CAPITAL_SCENARIO: HumanActionScenario = {
  key: "N",
  label: "Cash V1 D — Consider adding + known deployable capital",
  input: {
    ...CONSIDER_ADDING_SCENARIO.input,
    personalContext: humanActionPersonal({
      personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
      hasDeployableCapital: true,
    }),
  },
};

const ADD_BLOCKED_BY_ZERO_CAPITAL_SCENARIO: HumanActionScenario = {
  key: "O",
  label: "Cash V1 E — Very strong improving thesis but $0 capital -> Hold, not Consider Adding",
  input: {
    ...CONSIDER_ADDING_SCENARIO.input,
    personalContext: humanActionPersonal({
      personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 5, riskAlignment: "ALIGNED" }),
      hasDeployableCapital: false,
    }),
  },
};

const SELL_UNKNOWN_CAPITAL_SCENARIO: HumanActionScenario = {
  key: "P",
  label: "Cash V1 F — Consider selling with capital unknown; an exit is never blocked/cautioned by capital status",
  input: {
    ...CONSIDER_SELLING_SCENARIO.input,
    personalContext: humanActionPersonal({
      personalRelevance: personalRelevance({ isHeld: true, portfolioWeightPercent: 9, riskAlignment: "ALIGNED" }),
      hasDeployableCapital: null,
      deployableCapitalContext: null,
    }),
  },
};

export const HUMAN_ACTION_SCENARIOS: HumanActionScenario[] = [
  CONSIDER_BUYING_SCENARIO,
  WAIT_SCENARIO,
  HOLD_SCENARIO,
  CONSIDER_ADDING_SCENARIO,
  CONSIDER_REDUCING_SCENARIO,
  CONSIDER_SELLING_SCENARIO,
  STAY_AWAY_SCENARIO,
  NO_ACTION_NEEDED_SCENARIO,
  INCOMPLETE_PROFILE_SCENARIO,
  COST_BASIS_UNKNOWN_SCENARIO,
  BUY_WITH_CAPITAL_SCENARIO,
  BUY_ZERO_CAPITAL_SCENARIO,
  BUY_UNKNOWN_CAPITAL_SCENARIO,
  ADD_WITH_CAPITAL_SCENARIO,
  ADD_BLOCKED_BY_ZERO_CAPITAL_SCENARIO,
  SELL_UNKNOWN_CAPITAL_SCENARIO,
];

export function buildHumanActionPreviewDecisions() {
  return HUMAN_ACTION_SCENARIOS.map((scenario) => ({
    scenario,
    decision: buildHumanActionDecision(scenario.input),
  }));
}

// ---------------------------------------------------------------------------
// Action-First UX V1 Phase 51 — INTEGRATED examples through the REAL
// production components (`WavjorRadar`, `OpportunitiesFeed`,
// `RadarIntelligenceDrawer`), never a bespoke preview-only design system.
// Real `RadarSituationRecord`s (this file's own `baseRecord()`/`driver()`/
// `causeSnapshot()`/`decisionGuidance()`/`personalRelevance()` helpers) piped
// through the real `buildRadarIntelligencePresentation(record, context)` +
// `buildHumanActionDecision()` pipeline — every action below was verified
// against real computed output before being finalized here.
// ---------------------------------------------------------------------------

const ACTION_UNOWNED_STRONG_RECORD = baseRecord({
  primarySymbol: "NVDA",
  thesis: thesisSnapshot({ state: "CONFIRMED", horizon: "SWING" }),
  cause: causeSnapshot({
    classification: "CONFIRMED_CATALYST",
    primaryDriver: driver({ driverType: "EARNINGS", isCatalystLike: true, supportScore: 88 }),
    supportingDrivers: [
      driver({ driverType: "MOMENTUM", evidenceRefId: "ev-nvda-mom", supportScore: 85 }),
      driver({ driverType: "VOLUME", evidenceRefId: "ev-nvda-vol", supportScore: 80 }),
      driver({ driverType: "RELATIVE_STRENGTH", evidenceRefId: "ev-nvda-rs", supportScore: 80 }),
    ],
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 91, band: "EXCEPTIONAL", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 84, band: "HIGH", reasonCodes: ["fixture"] },
    action: "INVESTIGATE",
  }),
  personalRelevance: personalRelevance({ relevanceClass: "DIRECTLY_AFFECTS_YOU", riskAlignment: "ALIGNED" }),
});

const ACTION_OWNED_DETERIORATING_RECORD = baseRecord({
  primarySymbol: "TSLA",
  thesis: thesisSnapshot({ state: "WEAKENING", previousState: "CONFIRMED", horizon: "SWING" }),
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    primaryDriver: driver({ driverType: "MOMENTUM", supportScore: 60 }),
    contradictingEvidence: [
      { evidenceRefId: "ev-tsla-rs-c", driverType: "RELATIVE_STRENGTH", direction: "NEGATIVE", reasonCode: "contradicting:relative-strength-turned" },
    ],
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 55, band: "WATCHING", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 45, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "REVIEW_POSITION",
  }),
  personalRelevance: personalRelevance({ relevanceClass: "DIRECTLY_AFFECTS_YOU", isHeld: true, portfolioWeightPercent: 10, riskAlignment: "ALIGNED" }),
});

const ACTION_UNOWNED_WEAK_RECORD = baseRecord({
  primarySymbol: "ARX",
  thesis: thesisSnapshot({ state: "EARLY_SETUP", horizon: "SWING" }),
  cause: causeSnapshot({
    classification: "CAUSE_UNKNOWN",
    primaryDriver: driver({ driverType: "MOMENTUM", supportScore: 35, rawMetricValue: 3.1 }),
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 40, band: "EARLY_SETUP", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 44, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "WAIT_FOR_CONFIRMATION",
  }),
  personalRelevance: personalRelevance({ relevanceClass: "BROADER_OPPORTUNITY" }),
});

const ACTION_RISK_MISMATCH_RECORD = baseRecord({
  primarySymbol: "DOGE",
  thesis: thesisSnapshot({ state: "CONFIRMED", horizon: "SWING" }),
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    primaryDriver: driver({ driverType: "MOMENTUM", supportScore: 75 }),
    supportingDrivers: [driver({ driverType: "VOLUME", evidenceRefId: "ev-doge-vol", supportScore: 70 })],
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 78, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 60, band: "MODERATE", reasonCodes: ["fixture"] },
    action: "REVIEW_RISK",
  }),
  personalRelevance: personalRelevance({ relevanceClass: "BROADER_OPPORTUNITY", riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }),
});

function actionFirstHumanActionContext(overrides: {
  decisionProfile?: DecisionUserProfile | null;
  position?: PositionContext | null;
}) {
  return {
    now: FIXTURE_TIME,
    personal: { decisionProfile: overrides.decisionProfile ?? decisionProfile(), hasDeployableCapital: true, assetExcluded: false },
    position: overrides.position ?? null,
  };
}

const OWNED_DETERIORATING_POSITION: PositionContext = {
  quantity: 40,
  averageCost: 210,
  costBasisEstimated: false,
  currentPrice: 223.4,
  positionValue: 8936,
  portfolioWeightPercent: 10,
  unrealizedPLPercent: 6.4,
  unrealizedPLAbsolute: 536,
  holdingAgeDays: 90,
};

const OWNED_UNKNOWN_COST_BASIS_POSITION: PositionContext = {
  quantity: 40,
  averageCost: null,
  costBasisEstimated: true,
  currentPrice: 223.4,
  positionValue: 8936,
  portfolioWeightPercent: 10,
  unrealizedPLPercent: null,
  unrealizedPLAbsolute: null,
  holdingAgeDays: null,
};

const ACTION_NO_DATA_RECORD = baseRecord({
  primarySymbol: "MSFT",
  thesis: null,
  cause: null,
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 0, band: "IGNORE", hardGateApplied: true, reasonCodes: ["fixture"] },
    actionConfidence: { score: 0, band: "LOW", reasonCodes: ["fixture"] },
    action: "NO_ACTION",
  }),
  personalRelevance: personalRelevance({ relevanceClass: "MARKET_WIDE" }),
});

// ---------------------------------------------------------------------------
// Production Decision Consistency Fix Phase 43 — the exact reported bug,
// reproduced and demonstrated fixed: ONDS, owned, a STRONG-looking record
// (setup 97, action confidence 83, thesis lifecycle CONFIRMED) paired with
// a persisted CONSIDER_SELLING `DecisionSnapshot` (Weak/Stable thesis
// health, confidence 36%). Every surface below renders the SAME canonical
// action — never Dashboard "Consider selling" next to Opportunities "Wait".
// ---------------------------------------------------------------------------

const CROSS_SURFACE_ONDS_RECORD = baseRecord({
  primarySymbol: "ONDS",
  thesis: thesisSnapshot({ state: "CONFIRMED", horizon: "SWING" }),
  cause: causeSnapshot({
    classification: "LIKELY_DRIVER",
    primaryDriver: driver({ driverType: "MOMENTUM", supportScore: 88 }),
  }),
  decisionGuidance: decisionGuidance({
    setupQuality: { score: 97, band: "EXCEPTIONAL", hardGateApplied: false, reasonCodes: ["fixture"] },
    actionConfidence: { score: 83, band: "HIGH", reasonCodes: ["fixture"] },
    action: "REVIEW_RISK",
  }),
  personalRelevance: personalRelevance({
    relevanceClass: "DIRECTLY_AFFECTS_YOU",
    isHeld: true,
    portfolioWeightPercent: 34.8,
    riskAlignment: "ALIGNED",
  }),
});

const CROSS_SURFACE_ONDS_SNAPSHOT: DecisionSnapshot = {
  version: 5,
  userId: "dev-preview-user",
  symbol: "ONDS",
  action: "CONSIDER_SELLING",
  humanActionConfidence: "LOW",
  humanActionConfidenceScore: 36,
  urgency: "HIGH",
  thesisHealthState: "WEAK",
  thesisHealthTrend: "STABLE",
  thesisHealthScore: 42,
  // Opportunities staleness audit Part C — demonstrates the FIXED behavior:
  // a stability hold (`stabilityHeld: true` below) keeps a substantive
  // primary reason; "nothing changed" is now a separate stability line
  // (`HumanActionPresentation.stabilityStatusLabel`), never the reason text.
  reason: "The thesis has broken down.",
  watchNext: ["Whether thesis health stabilizes or keeps deteriorating"],
  supportingReasons: [],
  cautionReasons: [],
  criticalOverrideApplied: false,
  decisionBasis: "POSITION_RISK",
  stabilityHeld: true,
  engineVersion: 1,
  evidenceAgreementBand: "MIXED",
  evidenceAgreementScore: 55,
  evidenceCoverageFamilyCount: 3,
  contradictionSeverity: "MODERATE",
  owned: true,
  hasDeployableCapital: true,
  positionPlPercent: 2.3,
  positionWeightPercent: 34.8,
  costBasisKnown: true,
  profileFingerprint: null,
  observedAt: FIXTURE_TIME,
  actionChangedAt: FIXTURE_TIME,
  thesisChangedAt: FIXTURE_TIME,
  positionContextChangedAt: FIXTURE_TIME,
  primaryReasonCode: "PROFIT_PROTECTION",
};

export const CROSS_SURFACE_ONDS_PRESENTATION = buildRadarIntelligencePresentation(CROSS_SURFACE_ONDS_RECORD, {
  ...actionFirstHumanActionContext({ position: { ...OWNED_DETERIORATING_POSITION, portfolioWeightPercent: 34.8, unrealizedPLPercent: 2.3 } }),
  latestSnapshot: CROSS_SURFACE_ONDS_SNAPSHOT,
});

export const CROSS_SURFACE_ONDS_RECORDS = [CROSS_SURFACE_ONDS_RECORD];
export const CROSS_SURFACE_ONDS_RADAR_PRESENTATIONS = {
  [CROSS_SURFACE_ONDS_RECORD.radarSituationId]: CROSS_SURFACE_ONDS_PRESENTATION,
};
export const CROSS_SURFACE_ONDS_OPPORTUNITY_ITEM = {
  situation: CROSS_SURFACE_ONDS_RECORD,
  globalRank: null,
  globalScore: 97,
  personalRank: null,
  personalScore: 83,
  presentation: CROSS_SURFACE_ONDS_PRESENTATION,
  tier: "PRIMARY" as const,
  fusedSignalCount: 1,
  supportingSignals: [],
  cautionSignals: [],
};
export const CROSS_SURFACE_ONDS_TODAY = composeDashboardToday({
  snapshots: [CROSS_SURFACE_ONDS_SNAPSHOT],
  recentTransitions: [],
  presentations: CROSS_SURFACE_ONDS_RADAR_PRESENTATIONS,
});

// ---------------------------------------------------------------------------
// Production Semantic + Risk-Fit Cleanup V1 Phase 8 — the five-second
// comprehension test. AAPL/TSLA/SPCX below mirror the REAL shapes observed
// in production (Phase 1's audit): AAPL a genuine critical-override sell at
// 0% confidence, TSLA a recovered Hold, SPCX a calm, healthy Hold — each
// built entirely from a canonical DecisionSnapshot so ACTION / WHY /
// DECISION BASIS / CONFIDENCE / WHAT WOULD CHANGE are all readable without
// opening a second surface.
// ---------------------------------------------------------------------------

function fiveSecondTestSnapshot(overrides: Partial<DecisionSnapshot>): DecisionSnapshot {
  return {
    version: 1,
    userId: "dev-preview-user",
    symbol: "AAPL",
    action: "HOLD",
    humanActionConfidence: "HIGH",
    humanActionConfidenceScore: 90,
    urgency: "LOW",
    thesisHealthState: "STRONG",
    thesisHealthTrend: "STABLE",
    thesisHealthScore: 85,
    reason: "The thesis remains intact and nothing here currently requires a change.",
    watchNext: ["Thesis health and trend", "Whether contradicting evidence appears"],
    supportingReasons: [],
    cautionReasons: [],
    criticalOverrideApplied: false,
    decisionBasis: "MARKET_THESIS",
    stabilityHeld: false,
    engineVersion: 1,
    evidenceAgreementBand: "HIGH",
    evidenceAgreementScore: 80,
    evidenceCoverageFamilyCount: 3,
    contradictionSeverity: "NONE",
    owned: true,
    hasDeployableCapital: true,
    positionPlPercent: 5,
    positionWeightPercent: 10,
    costBasisKnown: true,
    profileFingerprint: null,
    observedAt: FIXTURE_TIME,
    actionChangedAt: FIXTURE_TIME,
    thesisChangedAt: FIXTURE_TIME,
    positionContextChangedAt: FIXTURE_TIME,
    primaryReasonCode: null,
    ...overrides,
  };
}

function fiveSecondTestPresentation(symbol: string, snapshot: DecisionSnapshot, weightPercent: number) {
  const record = baseRecord({
    primarySymbol: symbol,
    thesis: thesisSnapshot({ state: "CONFIRMED", horizon: "SWING" }),
    personalRelevance: personalRelevance({
      relevanceClass: "DIRECTLY_AFFECTS_YOU",
      isHeld: true,
      portfolioWeightPercent: weightPercent,
      riskAlignment: "ALIGNED",
    }),
  });
  return buildRadarIntelligencePresentation(record, {
    ...actionFirstHumanActionContext({ position: { ...OWNED_DETERIORATING_POSITION, portfolioWeightPercent: weightPercent } }),
    latestSnapshot: snapshot,
  });
}

/** AAPL — a genuine critical-override sell (WEAK/RAPIDLY_DETERIORATING) at a real confidenceScore of 0. The five-second test must show "Critical override," never a bare misleading "0%". */
export const FIVE_SECOND_TEST_AAPL = fiveSecondTestPresentation(
  "AAPL",
  fiveSecondTestSnapshot({
    symbol: "AAPL",
    action: "CONSIDER_SELLING",
    humanActionConfidence: "LOW",
    humanActionConfidenceScore: 0,
    urgency: "CRITICAL",
    thesisHealthState: "WEAK",
    thesisHealthTrend: "RAPIDLY_DETERIORATING",
    thesisHealthScore: 18,
    reason: "The thesis has broken down and evidence no longer supports it.",
    criticalOverrideApplied: true,
    decisionBasis: "MARKET_THESIS",
    positionPlPercent: 0.6,
    positionWeightPercent: 26,
    primaryReasonCode: "THESIS_INVALIDATING",
  }),
  26,
);

/** TSLA — recovered from a real Sell to Hold; decision basis is market evidence, confidence is real and moderate. */
export const FIVE_SECOND_TEST_TSLA = fiveSecondTestPresentation(
  "TSLA",
  fiveSecondTestSnapshot({
    symbol: "TSLA",
    action: "HOLD",
    humanActionConfidence: "HIGH",
    humanActionConfidenceScore: 88,
    urgency: "LOW",
    thesisHealthState: "STRONG",
    thesisHealthTrend: "STABLE",
    thesisHealthScore: 82,
    reason: "The thesis remains intact and nothing here currently requires a change.",
    decisionBasis: "MARKET_THESIS",
    positionPlPercent: 8,
    positionWeightPercent: 32.8,
  }),
  32.8,
);

/** SPCX — calm, healthy Hold, small position — nothing competes for attention. */
export const FIVE_SECOND_TEST_SPCX = fiveSecondTestPresentation(
  "SPCX",
  fiveSecondTestSnapshot({
    symbol: "SPCX",
    action: "HOLD",
    humanActionConfidence: "HIGH",
    humanActionConfidenceScore: 98,
    thesisHealthScore: 90,
    decisionBasis: "MARKET_THESIS",
    positionPlPercent: 0.8,
    positionWeightPercent: 4.1,
  }),
  4.1,
);

export const ACTION_FIRST_PRESENTATIONS = {
  unownedStrong: buildRadarIntelligencePresentation(ACTION_UNOWNED_STRONG_RECORD, actionFirstHumanActionContext({})),
  /**
   * KNOWN LIMITATION (see the final report's REMAINING_GAPS): the record ->
   * Human Action bridge (`from-radar-situation.ts`) has no persisted prior
   * `ThesisHealthComparisonInput` to compare against yet, so `trend` always
   * computes `STABLE` through this path today — a real `DETERIORATING`
   * read (needed for `CONSIDER_REDUCING`) isn't reachable via the
   * production bridge until a future phase persists a snapshot. This
   * record still demonstrates a real, honest `HOLD` for an owned position
   * with real P/L — `reducingViaDirectDecision`/`sellingViaDirectDecision`
   * below demonstrate the reduce/sell UI using the SAME real
   * `buildHumanActionDecision()` engine with an explicit (test-proven)
   * deteriorating `ThesisHealth`, exactly as V2.2's own dev preview already
   * does for `ThesisHealth` itself.
   */
  ownedHealthy: buildRadarIntelligencePresentation(
    ACTION_OWNED_DETERIORATING_RECORD,
    actionFirstHumanActionContext({ position: OWNED_DETERIORATING_POSITION }),
  ),
  unownedWeak: buildRadarIntelligencePresentation(ACTION_UNOWNED_WEAK_RECORD, actionFirstHumanActionContext({})),
  riskMismatch: buildRadarIntelligencePresentation(ACTION_RISK_MISMATCH_RECORD, actionFirstHumanActionContext({})),
  noData: buildRadarIntelligencePresentation(ACTION_NO_DATA_RECORD, actionFirstHumanActionContext({})),
  incompleteProfile: buildRadarIntelligencePresentation(
    ACTION_UNOWNED_STRONG_RECORD,
    actionFirstHumanActionContext({ decisionProfile: decisionProfile({ decisionReady: false, profileConfidence: "LOW" }) }),
  ),
  /** Phase 35 safety net: still a routine Hold (trend can't read Deteriorating via the bridge yet — see above), but the cost-basis-unknown caution reason renders regardless of the final action, proving the safety net fires independent of which action it ends up attached to. */
  unknownCostBasis: buildRadarIntelligencePresentation(
    ACTION_OWNED_DETERIORATING_RECORD,
    actionFirstHumanActionContext({ position: OWNED_UNKNOWN_COST_BASIS_POSITION }),
  ),
};

/**
 * Phase 51 E/F — Consider Reducing / Consider Selling through the Drawer,
 * using the SAME already-verified direct `HumanActionInput` fixtures from
 * `CONSIDER_REDUCING_SCENARIO`/`CONSIDER_SELLING_SCENARIO` above (real
 * `buildHumanActionDecision()`, not a second implementation) — bypasses
 * only the record->bridge step per the documented trend limitation, never
 * the engine itself. Wrapped into just enough of a
 * `RadarIntelligencePresentation` shape for the real `RadarIntelligenceDrawer`
 * component to render — every other field is honest placeholder context
 * (`cause: null`, etc.), never fabricated evidence.
 */
function presentationFromDirectDecision(
  scenario: HumanActionScenario,
  whatHappened: string,
): ReturnType<typeof buildRadarIntelligencePresentation> {
  const decision = buildHumanActionDecision(scenario.input);
  const base = buildRadarIntelligencePresentation(
    baseRecord({ primarySymbol: decision.assetSymbol }),
  );
  return {
    ...base,
    whatHappened,
    humanAction: buildHumanActionPresentation(decision),
    thesisHealth: { label: `${decision.thesisContext.health.state} · ${decision.thesisContext.health.trend}`.replace(/_/g, " ") },
  };
}

export const ACTION_FIRST_DRAWER_PRESENTATIONS = {
  reducing: presentationFromDirectDecision(
    CONSIDER_REDUCING_SCENARIO,
    "TSLA's thesis health has deteriorated materially while your position remains profitable.",
  ),
  selling: presentationFromDirectDecision(
    CONSIDER_SELLING_SCENARIO,
    "A critical contradiction now invalidates NVDA's thesis.",
  ),
  /**
   * News Intelligence V2 (Phase 56) — a real, non-null `cause.primaryDriver`
   * with headline/sourceName/sourceUrl all populated, so the Drawer's
   * "News / Catalyst" section renders its full COMPLETE-quality path: the
   * neutral `whatHappened` sentence, the `whyItMatters` sentence, and a real
   * "Read original source" link — through the unmodified real
   * `buildRadarIntelligencePresentation()`, not a second implementation.
   */
  newsWithCatalyst: buildRadarIntelligencePresentation(
    baseRecord({
      primarySymbol: "AAPL",
      relevance: { tier: "OWNED", personalImpact: 65, reasons: ["fixture"] },
      cause: causeSnapshot({
        classification: "CONFIRMED_CATALYST",
        confidenceScore: 88,
        primaryDriver: driver({
          driverType: "EARNINGS",
          isCatalystLike: true,
          headline: "Apple beats Q3 estimates on record Services revenue, raises full-year guidance",
          sourceName: "Reuters",
          sourceUrl: "https://www.reuters.com/example-aapl-earnings",
          supportScore: 90,
        }),
      }),
      personalRelevance: personalRelevance({
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
        isHeld: true,
        portfolioWeightPercent: 18,
        riskAlignment: "ALIGNED",
      }),
    }),
  ),
};

/** Dashboard scenario A: an owned position (Hold) alongside a strong new opportunity (Consider buying), rendered through the real `buildRadarCandidates()`/`WavjorRadar` pipeline. */
export const ACTION_FIRST_DASHBOARD_RECORDS = [ACTION_OWNED_DETERIORATING_RECORD, ACTION_UNOWNED_STRONG_RECORD];
/** Dashboard scenario B: nothing material — the real WavjorRadar empty state. */
export const ACTION_FIRST_NO_ACTION_RECORDS: RadarSituationRecord[] = [];
/** Dashboard scenario D: a single low-evidence WAIT card. */
export const ACTION_FIRST_WAIT_RECORDS = [ACTION_UNOWNED_WEAK_RECORD];
/** Opportunities scenario C: Consider buying / Wait / Stay away side by side. */
export const ACTION_FIRST_OPPORTUNITIES_RECORDS = [
  ACTION_UNOWNED_STRONG_RECORD,
  ACTION_UNOWNED_WEAK_RECORD,
  ACTION_RISK_MISMATCH_RECORD,
];
