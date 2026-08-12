import { describe, expect, it } from "vitest";
import { applyComplianceGate } from "@/features/signal-engine/compliance";
import { assessSignals } from "@/features/signal-engine/assessment";
import {
  buildEngineInput,
  buildEventSituation,
  buildSituation,
} from "@/features/signal-engine/test-fixtures";
import type { SignalActionDirection, SignalAssessment } from "@/features/signal-engine/types";

/** An assessment whose top-level flags all CLAIM health, but whose evidence contains zero live supporting refs — the exact shape a bypass attempt would take. */
function buildForgedAssessment(overrides: Partial<SignalAssessment> = {}): SignalAssessment {
  return {
    signalId: "sig:asset:AAPL",
    entityType: "asset",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: ["forged"],
    strength: { score: 90, band: "STRONG", components: ["forged"] },
    actionDirection: "CONSIDER_NEW_POSITION",
    actionReasons: ["forged"],
    relevance: {
      tier: "NONE",
      positionWeightPercent: null,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: false,
      reasons: [],
    },
    timeHorizon: "SHORT",
    horizonReasons: [],
    review: {
      reviewAfterDays: 7,
      reviewAt: "2026-08-16T12:00:00.000Z",
      basis: "HORIZON_DEFAULT",
      catalystRefId: null,
      reasons: [],
    },
    invalidationConditions: [
      {
        type: "CRITICAL_EVIDENCE_STALE",
        evidenceRefIds: [],
        params: { maxAgeHours: 72 },
        reasonCode: "invalidation:evidence-currency-required",
      },
    ],
    evidence: [
      {
        refId: "fus:mock",
        situationType: "COMPANY_EVENT",
        subjectKey: "asset:AAPL:event:mock",
        direction: "POSITIVE",
        importanceBand: "HIGH",
        confidenceScore: 90,
        window: null,
        role: "PRIMARY",
        evidenceFamilies: ["event"],
        conflictCount: 0,
        observedAt: "2026-08-09T12:00:00.000Z",
        effectiveAt: "2026-08-09T12:00:00.000Z",
        isSimulated: true,
        provenance: "MOCK",
        supportStatus: "SUPPORTING", // forged claim — the gate must re-check provenance itself
        reasonCode: "forged",
      },
    ],
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE", // forged claim
    isSimulated: false, // forged claim
    compliance: { actionEligible: true, reasons: ["forged"] }, // forged claim
    cause: null,
    ...overrides,
  };
}

describe("compliance final gate", () => {
  it("cannot be bypassed: re-derives eligibility from evidence, ignoring forged flags", () => {
    const gated = applyComplianceGate(buildForgedAssessment());
    expect(gated.compliance.actionEligible).toBe(false);
    expect(gated.compliance.reasons).toContain("compliance:no-live-supporting-evidence");
    expect(gated.actionDirection).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("blocks forbidden trade vocabulary even if the type system were bypassed", () => {
    const gated = applyComplianceGate(
      buildForgedAssessment({ actionDirection: "BUY" as SignalActionDirection }),
    );
    expect(gated.compliance.actionEligible).toBe(false);
    expect(gated.compliance.reasons).toContain("compliance:forbidden-action-vocabulary");
    expect(gated.actionDirection).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("never strips risk/invalidation information or rewrites market truth when blocking", () => {
    const forged = buildForgedAssessment();
    const gated = applyComplianceGate(forged);
    expect(gated.invalidationConditions).toEqual(forged.invalidationConditions);
    expect(gated.direction).toBe(forged.direction);
    expect(gated.strength).toEqual(forged.strength);
    expect(gated.evidence).toEqual(forged.evidence);
    expect(gated.freshness).toBe(forged.freshness);
  });

  it("blocks stale and unknown freshness", () => {
    const stale = applyComplianceGate(buildForgedAssessment({ freshness: "STALE" }));
    expect(stale.compliance.reasons).toContain("compliance:freshness-stale");
    const unknown = applyComplianceGate(buildForgedAssessment({ freshness: "UNKNOWN" }));
    expect(unknown.compliance.reasons).toContain("compliance:freshness-unknown");
  });

  it("passes a genuinely live, fresh, determined signal", () => {
    const [signal] = assessSignals(
      buildEngineInput({ situations: [buildSituation(), buildEventSituation()] }),
    );
    expect(signal.compliance.actionEligible).toBe(true);
    expect(signal.compliance.reasons).toEqual(["compliance:passed"]);
  });

  it("blocks simulated-only signals end-to-end (mock can never become a live recommendation)", () => {
    const [signal] = assessSignals(
      buildEngineInput({
        situations: [buildSituation({ isSimulated: true, provenance: "MOCK" })],
      }),
    );
    expect(signal.compliance.actionEligible).toBe(false);
    expect(signal.actionDirection).toBe("INSUFFICIENT_EVIDENCE");
  });
});
