import { describe, expect, it } from "vitest";
import { normalizeDecisionSnapshotPayload } from "@/features/decision-tracking/snapshot-normalize";
import { buildHumanActionPresentationFromSnapshot } from "@/features/decision-tracking/presentation";

/**
 * P0 regression (2026-08-15) — production-equivalent payload: the exact
 * shape a real `version: 1` `decision_snapshots` row has (verified directly
 * against production — 6 of 27 real rows, including the controlled test
 * user's MSFT snapshot, are missing exactly these keys). Predates
 * "Production Decision Consistency Fix" adding
 * reason/watchNext/supportingReasons/cautionReasons/criticalOverrideApplied/
 * decisionBasis/hasDeployableCapital to the schema.
 */
const LEGACY_V1_PAYLOAD = {
  owned: true,
  action: "CONSIDER_SELLING",
  symbol: "MSFT",
  userId: "4f5b9b43-6bd1-4b7f-89ad-a2d0be944c15",
  urgency: "SOON",
  version: 1,
  observedAt: "2026-08-01T00:00:00.000Z",
  costBasisKnown: true,
  actionChangedAt: "2026-08-01T00:00:00.000Z",
  thesisChangedAt: "2026-08-01T00:00:00.000Z",
  positionPlPercent: -5,
  primaryReasonCode: null,
  thesisHealthScore: 40,
  thesisHealthState: "WEAKENING",
  thesisHealthTrend: "DETERIORATING",
  profileFingerprint: null,
  contradictionSeverity: "NONE",
  evidenceAgreementBand: "MODERATE",
  humanActionConfidence: "MEDIUM",
  positionWeightPercent: 5,
  evidenceAgreementScore: 50,
  positionContextChangedAt: "2026-08-01T00:00:00.000Z",
  humanActionConfidenceScore: 50,
  evidenceCoverageFamilyCount: 2,
  // Deliberately absent, matching the real legacy row: reason, watchNext,
  // supportingReasons, cautionReasons, criticalOverrideApplied,
  // decisionBasis, hasDeployableCapital.
};

describe("normalizeDecisionSnapshotPayload", () => {
  it("defaults every missing required array field to an empty array, not undefined", () => {
    const result = normalizeDecisionSnapshotPayload(LEGACY_V1_PAYLOAD);

    expect(Array.isArray(result.watchNext)).toBe(true);
    expect(result.watchNext).toEqual([]);
    expect(Array.isArray(result.supportingReasons)).toBe(true);
    expect(result.supportingReasons).toEqual([]);
    expect(Array.isArray(result.cautionReasons)).toBe(true);
    expect(result.cautionReasons).toEqual([]);
  });

  it("defaults the other missing Production Decision Consistency Fix fields honestly", () => {
    const result = normalizeDecisionSnapshotPayload(LEGACY_V1_PAYLOAD);

    expect(result.reason).toBe("");
    expect(result.criticalOverrideApplied).toBe(false);
    expect(result.decisionBasis).toBe("MIXED");
    expect(result.hasDeployableCapital).toBeNull();
  });

  it("preserves every field a current-schema row already has, unchanged", () => {
    const currentPayload = {
      ...LEGACY_V1_PAYLOAD,
      version: 5,
      reason: "Real reason text",
      watchNext: ["Watch for X"],
      supportingReasons: ["Support A"],
      cautionReasons: ["Caution B"],
      criticalOverrideApplied: true,
      decisionBasis: "MARKET_THESIS",
      hasDeployableCapital: true,
    };

    const result = normalizeDecisionSnapshotPayload(currentPayload);

    expect(result.reason).toBe("Real reason text");
    expect(result.watchNext).toEqual(["Watch for X"]);
    expect(result.supportingReasons).toEqual(["Support A"]);
    expect(result.cautionReasons).toEqual(["Caution B"]);
    expect(result.criticalOverrideApplied).toBe(true);
    expect(result.decisionBasis).toBe("MARKET_THESIS");
    expect(result.hasDeployableCapital).toBe(true);
  });

  it("never produces a HumanActionPresentation whose .length-accessed fields are undefined", () => {
    const normalized = normalizeDecisionSnapshotPayload(LEGACY_V1_PAYLOAD);
    const presentation = buildHumanActionPresentationFromSnapshot(normalized);

    // The exact production TypeError this regression guards against:
    // "Cannot read properties of undefined (reading 'length')".
    expect(() => presentation.watchNext.length).not.toThrow();
    expect(() => presentation.supportingReasons.length).not.toThrow();
    expect(() => presentation.cautionReasons.length).not.toThrow();
    expect(presentation.watchNext).toEqual([]);
    expect(presentation.supportingReasons).toEqual([]);
    expect(presentation.cautionReasons).toEqual([]);
  });
});
