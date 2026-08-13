import { describe, expect, it } from "vitest";
import { computeSetupQuality } from "@/features/decision-guidance/setup-quality";
import { buildDecisionGuidanceTruthInput } from "@/features/decision-guidance/test-fixtures";

describe("decision-guidance/setup-quality — computeSetupQuality", () => {
  it("1. a strong, confirmed, fresh, multi-family setup scores EXCEPTIONAL", () => {
    const result = computeSetupQuality(buildDecisionGuidanceTruthInput());
    expect(result.band).toBe("EXCEPTIONAL");
    expect(result.hardGateApplied).toBe(false);
  });

  it("2. simulated evidence is a hard gate to IGNORE, regardless of otherwise-strong inputs", () => {
    const result = computeSetupQuality(buildDecisionGuidanceTruthInput({ isSimulated: true }));
    expect(result.band).toBe("IGNORE");
    expect(result.hardGateApplied).toBe(true);
  });

  it("3. non-evidentiary provenance is a hard gate to IGNORE", () => {
    const result = computeSetupQuality(buildDecisionGuidanceTruthInput({ provenance: "MOCK" }));
    expect(result.band).toBe("IGNORE");
  });

  it("4. UNKNOWN direction is a hard gate to IGNORE", () => {
    const result = computeSetupQuality(buildDecisionGuidanceTruthInput({ direction: "UNKNOWN" }));
    expect(result.band).toBe("IGNORE");
  });

  it("5. STALE freshness is a hard gate to IGNORE", () => {
    const result = computeSetupQuality(buildDecisionGuidanceTruthInput({ freshness: "STALE" }));
    expect(result.band).toBe("IGNORE");
  });

  it("6. an INVALIDATED thesis is a hard gate to IGNORE even with otherwise-strong evidence", () => {
    const result = computeSetupQuality(
      buildDecisionGuidanceTruthInput({
        thesis: {
          state: "INVALIDATED",
          sinceAt: "2026-08-01T00:00:00.000Z",
          previousState: null,
          reasonCodes: [],
          confirmationScore: 10,
          horizon: "SWING",
          cause: null,
          materialUpdates: [],
        },
      }),
    );
    expect(result.band).toBe("IGNORE");
  });

  it("7. no thesis, no signal, single-family evidence, AGING freshness scores WATCHING or EARLY_SETUP, never IGNORE", () => {
    const result = computeSetupQuality(
      buildDecisionGuidanceTruthInput({
        thesis: null,
        signalLink: null,
        evidenceQuality: { liveSupportingCount: 1, familyCount: 1, maxConfidenceScore: 40 },
        freshness: "AGING",
      }),
    );
    expect(result.hardGateApplied).toBe(false);
    expect(["WATCHING", "EARLY_SETUP"]).toContain(result.band);
  });

  it("8. contradicting evidence lowers the score without ever pushing it negative", () => {
    const withoutContradiction = computeSetupQuality(buildDecisionGuidanceTruthInput());
    const withContradiction = computeSetupQuality(
      buildDecisionGuidanceTruthInput({
        cause: {
          classification: "LIKELY_DRIVER",
          primaryDriver: null,
          supportingDrivers: [],
          contradictingEvidence: [
            {
              evidenceRefId: "ref-1",
              driverType: "MOMENTUM",
              direction: "NEGATIVE",
              reasonCode: "fixture",
            },
            {
              evidenceRefId: "ref-2",
              driverType: "MOMENTUM",
              direction: "NEGATIVE",
              reasonCode: "fixture",
            },
            {
              evidenceRefId: "ref-3",
              driverType: "MOMENTUM",
              direction: "NEGATIVE",
              reasonCode: "fixture",
            },
          ],
          confidenceScore: 70,
          temporalFit: "STRONG",
          directionFit: "ALIGNED",
          reasonCodes: [],
        },
      }),
    );
    expect(withContradiction.score).toBeLessThan(withoutContradiction.score);
    expect(withContradiction.score).toBeGreaterThanOrEqual(0);
  });

  it("9. repeated thesis material updates apply an instability penalty", () => {
    const stable = computeSetupQuality(buildDecisionGuidanceTruthInput());
    const unstable = computeSetupQuality(
      buildDecisionGuidanceTruthInput({
        thesis: {
          state: "CONFIRMED",
          sinceAt: "2026-08-01T00:00:00.000Z",
          previousState: null,
          reasonCodes: [],
          confirmationScore: 70,
          horizon: "SWING",
          cause: null,
          materialUpdates: [
            {
              occurredAt: "2026-08-05T00:00:00.000Z",
              reasonCodes: [],
              previousCauseClassification: null,
              newCauseClassification: "LIKELY_DRIVER",
              previousConfirmationScore: 10,
              newConfirmationScore: 40,
            },
            {
              occurredAt: "2026-08-06T00:00:00.000Z",
              reasonCodes: [],
              previousCauseClassification: "LIKELY_DRIVER",
              newCauseClassification: "CAUSE_UNKNOWN",
              previousConfirmationScore: 40,
              newConfirmationScore: 20,
            },
          ],
        },
      }),
    );
    expect(unstable.score).toBeLessThan(stable.score);
  });

  it("10. determinism — identical input produces an identical assessment", () => {
    const input = buildDecisionGuidanceTruthInput();
    expect(computeSetupQuality(input)).toEqual(computeSetupQuality(input));
  });
});
