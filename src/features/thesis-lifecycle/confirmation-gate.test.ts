import { describe, expect, it } from "vitest";
import {
  CONFIRMATION_THRESHOLD_SCORE,
  MINIMUM_EARLY_SETUP_SCORE,
  computeConfirmationScore,
  meetsConfirmationThreshold,
  meetsEarlySetupGate,
} from "@/features/thesis-lifecycle/confirmation-gate";
import {
  buildCauseSnapshot,
  buildRadarEvidenceQuality,
  buildRadarSeverity,
  buildThesisAssessment,
} from "@/features/thesis-lifecycle/test-fixtures";

describe("thesis-lifecycle/confirmation-gate — computeConfirmationScore", () => {
  it("severity + evidence alone can reach the confirmation threshold without any cause (Phase 4F: catalyst never mandatory)", () => {
    const { score } = computeConfirmationScore({
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: null,
    });
    expect(score).toBeGreaterThanOrEqual(CONFIRMATION_THRESHOLD_SCORE);
  });

  it("a real catalyst strengthens the score", () => {
    const withoutCause = computeConfirmationScore({
      severity: buildRadarSeverity(),
      evidenceQuality: buildRadarEvidenceQuality(),
      cause: null,
    });
    const withCause = computeConfirmationScore({
      severity: buildRadarSeverity(),
      evidenceQuality: buildRadarEvidenceQuality(),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 90 }),
    });
    expect(withCause.score).toBeGreaterThan(withoutCause.score);
  });

  it("CAUSE_UNKNOWN contributes exactly 0, never a negative", () => {
    const { score } = computeConfirmationScore({
      severity: buildRadarSeverity({ score: 0 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 0, familyCount: 0 }),
      cause: buildCauseSnapshot({ classification: "CAUSE_UNKNOWN", confidenceScore: 0 }),
    });
    expect(score).toBe(0);
  });

  it("contradicting evidence penalizes, capped at MAX_CONTRADICTION_PENALTY (20)", () => {
    const manyContradictions = computeConfirmationScore({
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        confidenceScore: 100,
        contradictingEvidence: [
          { evidenceRefId: "a", driverType: "MARKET_MOVE", direction: "NEGATIVE", reasonCode: "x" },
          { evidenceRefId: "b", driverType: "MARKET_MOVE", direction: "NEGATIVE", reasonCode: "x" },
          { evidenceRefId: "c", driverType: "MARKET_MOVE", direction: "NEGATIVE", reasonCode: "x" },
        ],
      }),
    });
    const noContradictions = computeConfirmationScore({
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 3, familyCount: 3 }),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 100 }),
    });
    expect(noContradictions.score - manyContradictions.score).toBe(20);
  });

  it("score is clamped to [0, 100]", () => {
    const { score } = computeConfirmationScore({
      severity: buildRadarSeverity({ score: 100 }),
      evidenceQuality: buildRadarEvidenceQuality({ liveSupportingCount: 99, familyCount: 99 }),
      cause: buildCauseSnapshot({ classification: "CONFIRMED_CATALYST", confidenceScore: 100 }),
    });
    expect(score).toBeLessThanOrEqual(100);
    expect(score).toBeGreaterThanOrEqual(0);
  });

  it("emits a reason code for every non-zero contribution", () => {
    const { reasons } = computeConfirmationScore({
      severity: buildRadarSeverity({ score: 60 }),
      evidenceQuality: buildRadarEvidenceQuality(),
      cause: buildCauseSnapshot(),
    });
    expect(reasons.some((r) => r.startsWith("thesis:severity-contribution"))).toBe(true);
    expect(reasons.some((r) => r.startsWith("thesis:evidence-contribution"))).toBe(true);
    expect(reasons.some((r) => r.startsWith("thesis:cause-contribution"))).toBe(true);
  });
});

describe("thesis-lifecycle/confirmation-gate — meetsEarlySetupGate", () => {
  it("passes for real, fresh, directional, non-contradictory evidence above the minimum score", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment(), 41)).toBe(true);
  });

  it("fails closed on simulated evidence regardless of score", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment({ isSimulated: true }), 100)).toBe(false);
  });

  it("fails closed on non-evidentiary provenance (MOCK/FALLBACK) regardless of score", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment({ provenance: "MOCK" }), 100)).toBe(false);
  });

  it("fails closed on UNKNOWN direction — a real market-direction primitive is required", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment({ direction: "UNKNOWN" }), 100)).toBe(false);
  });

  it("fails closed on STALE freshness", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment({ freshness: "STALE" }), 100)).toBe(false);
  });

  it("fails closed on UNKNOWN freshness", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment({ freshness: "UNKNOWN" }), 100)).toBe(false);
  });

  it("AGING freshness is still acceptable", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment({ freshness: "AGING" }), 41)).toBe(true);
  });

  it("fails closed on a CONTRADICTORY cause direction fit regardless of score", () => {
    expect(
      meetsEarlySetupGate(
        buildThesisAssessment({ cause: buildCauseSnapshot({ directionFit: "CONTRADICTORY" }) }),
        100,
      ),
    ).toBe(false);
  });

  it("fails below MINIMUM_EARLY_SETUP_SCORE even with otherwise-perfect evidence", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment(), MINIMUM_EARLY_SETUP_SCORE - 1)).toBe(false);
  });

  it("passes exactly at MINIMUM_EARLY_SETUP_SCORE", () => {
    expect(meetsEarlySetupGate(buildThesisAssessment(), MINIMUM_EARLY_SETUP_SCORE)).toBe(true);
  });
});

describe("thesis-lifecycle/confirmation-gate — meetsConfirmationThreshold", () => {
  it("fails just below the threshold", () => {
    expect(meetsConfirmationThreshold(CONFIRMATION_THRESHOLD_SCORE - 1)).toBe(false);
  });

  it("passes exactly at the threshold", () => {
    expect(meetsConfirmationThreshold(CONFIRMATION_THRESHOLD_SCORE)).toBe(true);
  });
});
