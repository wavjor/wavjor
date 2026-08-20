import { describe, expect, it } from "vitest";
import {
  evaluateSetupStateMaterialChange,
  SETUP_MATERIAL_STRENGTH_SCORE_DELTA,
} from "@/features/master-brain/global/setup-state-material-change";
import { computeSetupStateHash } from "@/features/master-brain/global/setup-state-hash";
import type { CanonicalEvidence } from "@/features/master-brain/evidence/types";
import type { SetupState } from "@/features/master-brain/global/types";

function buildEvidence(overrides: Partial<CanonicalEvidence> = {}): CanonicalEvidence {
  return {
    evidenceId: "e1",
    sourceRef: "src:1",
    semanticCategory: null,
    informationFamily: null,
    provenanceClass: "MARKET",
    dedupGroupId: null,
    relationship: "SUPPORTS",
    reliability: "HIGH",
    effectiveAt: null,
    observedAt: "2026-08-19T10:00:00.000Z",
    isEvidentiary: true,
    ...overrides,
  };
}

function buildSetupState(overrides: Partial<SetupState> = {}): SetupState {
  const base = {
    setupId: "sig:asset:AAPL",
    symbol: "AAPL",
    direction: "POSITIVE" as const,
    directionReasons: [],
    strengthScore: 70,
    strengthBand: "STRONG" as const,
    timeHorizon: "MEDIUM" as const,
    invalidationConditionTypes: [],
    evidence: [buildEvidence()],
    provenance: "LIVE" as const,
    evidenceInformationFamilies: [],
    freshness: {
      evaluatedAt: "2026-08-19T12:00:00.000Z",
      latestObservationAt: "2026-08-19T11:55:00.000Z",
      ageMinutes: 5,
      expectedCadenceMinutes: 15,
      state: "FRESH" as const,
      dataAvailability: "AVAILABLE" as const,
      reasons: [],
    },
    reliability: { band: "HIGH" as const, degradedBy: [] },
    point: {
      effectiveAt: null,
      ingestedAt: "2026-08-19T11:55:00.000Z",
      evaluatedAt: "2026-08-19T12:00:00.000Z",
    },
    version: {
      schemaVersion: 1,
      engine: "test",
      engineVersion: 1,
      evaluatedAt: "2026-08-19T12:00:00.000Z",
      sourceStateIds: [],
      supersedesStateId: null,
    },
    ...overrides,
  };
  return { ...base, stateHash: computeSetupStateHash(base) };
}

describe("evaluateSetupStateMaterialChange — initial/no-op", () => {
  it("the first evaluation of a setup is never a change", () => {
    const result = evaluateSetupStateMaterialChange(null, buildSetupState());
    expect(result.changed).toBe(false);
    expect(result.material).toBe(false);
  });

  it("evaluated_at-only churn (identical semantic content, different timestamps) is NOT a change at all", () => {
    const previous = buildSetupState({
      version: {
        schemaVersion: 1,
        engine: "test",
        engineVersion: 1,
        evaluatedAt: "2026-08-19T12:00:00.000Z",
        sourceStateIds: [],
        supersedesStateId: null,
      },
    });
    const next = buildSetupState({
      version: {
        schemaVersion: 1,
        engine: "test",
        engineVersion: 1,
        evaluatedAt: "2026-08-19T12:15:00.000Z",
        sourceStateIds: [],
        supersedesStateId: null,
      },
    });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.changed).toBe(false);
    expect(result.material).toBe(false);
  });

  it("evidence reordering (same semantic set, different array order) is NOT a change", () => {
    const a = buildEvidence({ evidenceId: "e1" });
    const b = buildEvidence({ evidenceId: "e2" });
    const previous = buildSetupState({ evidence: [a, b] });
    const next = buildSetupState({ evidence: [b, a] });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.changed).toBe(false);
  });

  it("a tiny in-band strength wobble (below the material delta) is a change but NOT material", () => {
    const previous = buildSetupState({ strengthScore: 70 });
    const next = buildSetupState({
      strengthScore: 70 + (SETUP_MATERIAL_STRENGTH_SCORE_DELTA - 1),
    });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.changed).toBe(true);
    expect(result.material).toBe(false);
  });
});

describe("evaluateSetupStateMaterialChange — material transitions", () => {
  it("a direction change is material", () => {
    const previous = buildSetupState({ direction: "POSITIVE" });
    const next = buildSetupState({ direction: "NEGATIVE" });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toContain("setup:direction-changed");
  });

  it("a strength-BAND boundary crossing is material even with a small score delta", () => {
    const previous = buildSetupState({ strengthScore: 44, strengthBand: "WEAK" });
    const next = buildSetupState({ strengthScore: 45, strengthBand: "MODERATE" });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toContain("setup:strength-band-changed");
  });

  it("a strength-score move at/above the material delta, within the same band, is material", () => {
    const previous = buildSetupState({ strengthScore: 70, strengthBand: "STRONG" });
    const next = buildSetupState({
      strengthScore: 70 + SETUP_MATERIAL_STRENGTH_SCORE_DELTA,
      strengthBand: "STRONG",
    });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toContain("setup:strength-score-material-move");
  });

  it("a time horizon change is material", () => {
    const previous = buildSetupState({ timeHorizon: "MEDIUM" });
    const next = buildSetupState({ timeHorizon: "SHORT" });
    expect(evaluateSetupStateMaterialChange(previous, next).material).toBe(true);
  });

  it("a reliability band boundary crossing is material", () => {
    const previous = buildSetupState({ reliability: { band: "HIGH", degradedBy: [] } });
    const next = buildSetupState({
      reliability: { band: "MODERATE", degradedBy: ["MISSING_INPUT"] },
    });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toContain("setup:reliability-boundary-crossed");
  });

  it("transitioning INTO an action-relevant STALE freshness state is material", () => {
    const previous = buildSetupState({
      freshness: {
        evaluatedAt: "x",
        latestObservationAt: "x",
        ageMinutes: 5,
        expectedCadenceMinutes: 15,
        state: "FRESH",
        dataAvailability: "AVAILABLE",
        reasons: [],
      },
    });
    const next = buildSetupState({
      freshness: {
        evaluatedAt: "x",
        latestObservationAt: "x",
        ageMinutes: 200,
        expectedCadenceMinutes: 15,
        state: "STALE",
        dataAvailability: "AVAILABLE",
        reasons: [],
      },
    });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toContain("setup:freshness-stale-transition");
  });

  it("transitioning between FRESH and AGING (neither is STALE) is NOT material on freshness alone", () => {
    const previous = buildSetupState({
      freshness: {
        evaluatedAt: "x",
        latestObservationAt: "x",
        ageMinutes: 5,
        expectedCadenceMinutes: 15,
        state: "FRESH",
        dataAvailability: "AVAILABLE",
        reasons: [],
      },
    });
    const next = buildSetupState({
      freshness: {
        evaluatedAt: "x",
        latestObservationAt: "x",
        ageMinutes: 10,
        expectedCadenceMinutes: 15,
        state: "AGING",
        dataAvailability: "AVAILABLE",
        reasons: [],
      },
    });
    expect(evaluateSetupStateMaterialChange(previous, next).material).toBe(false);
  });

  it("a semantically different evidence SET is material even with unchanged direction/strength", () => {
    const previous = buildSetupState({ evidence: [buildEvidence({ evidenceId: "e1" })] });
    const next = buildSetupState({
      evidence: [buildEvidence({ evidenceId: "e1" }), buildEvidence({ evidenceId: "e2" })],
    });
    const result = evaluateSetupStateMaterialChange(previous, next);
    expect(result.material).toBe(true);
    expect(result.reasonCodes).toContain("setup:evidence-set-changed");
  });
});
