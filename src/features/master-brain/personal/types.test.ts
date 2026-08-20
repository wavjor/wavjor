import { describe, expect, it } from "vitest";
import {
  toFinalDecisionState,
  toPersonalOpportunityState,
} from "@/features/master-brain/personal/types";
import type { HumanActionDecision } from "@/features/human-action-engine/types";
import type { SetupState } from "@/features/master-brain/global/types";

const FRESHNESS_FIXTURE = {
  evaluatedAt: "x",
  latestObservationAt: null,
  ageMinutes: null,
  expectedCadenceMinutes: null,
  state: "UNKNOWN" as const,
  dataAvailability: "UNAVAILABLE" as const,
  reasons: [],
};
const VERSION_FIXTURE = {
  schemaVersion: 1,
  engine: "test",
  engineVersion: 1,
  evaluatedAt: "x",
  sourceStateIds: [],
  supersedesStateId: null,
};
const POINT_FIXTURE = { effectiveAt: null, ingestedAt: "x", evaluatedAt: "x" };

function buildSetupState(overrides: Partial<SetupState> = {}): SetupState {
  return {
    setupId: "sig:asset:AAPL",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: [],
    strengthScore: 70,
    strengthBand: "STRONG",
    timeHorizon: "MEDIUM",
    invalidationConditionTypes: [],
    evidence: [],
    provenance: "LIVE",
    evidenceInformationFamilies: [],
    stateHash: "test-hash",
    freshness: FRESHNESS_FIXTURE,
    reliability: { band: "HIGH", degradedBy: [] },
    point: POINT_FIXTURE,
    version: VERSION_FIXTURE,
    ...overrides,
  };
}

function buildDecision(overrides: Partial<HumanActionDecision> = {}): HumanActionDecision {
  return {
    assetSymbol: "AAPL",
    action: "CONSIDER_SELLING",
    actionLabel: "Consider selling",
    confidence: "MODERATE",
    confidenceScore: 55,
    urgency: "MEDIUM",
    reason: "Thesis health deteriorated.",
    supportingReasons: [],
    cautionReasons: [],
    decisionBasis: "MARKET_THESIS",
    watchNext: [],
    whatWouldChangeDecision: [],
    positionContext: null,
    evidenceContext: {
      agreementBand: "HIGH",
      coverageFamilyCount: 2,
      contradictionSeverity: "NONE",
    },
    thesisContext: {
      health: {
        state: "WEAKENING",
        trend: "DECLINING",
        score: 40,
        agreement: { band: "MODERATE", score: 50 },
      } as never,
      thesisLifecycleState: null,
      causeClassification: null,
      setupQuality: { band: "WATCHING", hardGateApplied: false } as never,
      technicalActionConfidenceBand: "MODERATE",
    },
    personalContext: {
      personalRelevance: null,
      decisionProfile: null,
      hasDeployableCapital: null,
      assetExcluded: false,
    },
    criticalOverrideApplied: false,
    stabilityHeld: false,
    technicalGuidance: "REVIEW_POSITION",
    technicalConflict: false,
    generatedAt: "2026-08-19T10:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

describe("toFinalDecisionState", () => {
  it("wraps HumanActionDecision verbatim — never redefines or copies the action enum", () => {
    const decision = buildDecision();
    const state = toFinalDecisionState({
      userId: "user-1",
      symbol: "AAPL",
      decision,
      freshness: FRESHNESS_FIXTURE,
      reliability: { band: "HIGH", degradedBy: [] },
      point: POINT_FIXTURE,
      version: VERSION_FIXTURE,
    });

    // The decision object itself is carried over unchanged — not rebuilt field-by-field.
    expect(state.decision).toBe(decision);
    // `action` is always read from `decision.action`, never an independent value.
    expect(state.action).toBe(decision.action);
    expect(state.action).toBe("CONSIDER_SELLING");
  });
});

describe("toPersonalOpportunityState — personal state consuming canonical global state", () => {
  it("references the global SetupState's id/symbol without copying its evidence/direction/strength", () => {
    const setup = buildSetupState();
    const personal = toPersonalOpportunityState({
      userId: "user-1",
      setup,
      isHeld: true,
      isWatched: false,
      portfolioWeightPercent: 12.5,
      freshness: FRESHNESS_FIXTURE,
      reliability: { band: "HIGH", degradedBy: [] },
      point: POINT_FIXTURE,
      version: VERSION_FIXTURE,
    });

    expect(personal.setupId).toBe(setup.setupId);
    expect(personal.symbol).toBe(setup.symbol);
    expect(personal.isHeld).toBe(true);
    expect(personal.portfolioWeightPercent).toBe(12.5);
    expect(personal).not.toHaveProperty("evidence");
    expect(personal).not.toHaveProperty("direction");
    expect(personal).not.toHaveProperty("strengthScore");
  });
});
