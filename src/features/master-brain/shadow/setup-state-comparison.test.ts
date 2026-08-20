import { describe, expect, it } from "vitest";
import { compareLegacySignalToShadowSetupState } from "@/features/master-brain/shadow/setup-state-comparison";
import { toSetupState } from "@/features/master-brain/adapters/signal-engine-adapter";
import type { SignalEvidenceRef, WavjorSignal } from "@/features/signal-engine/types";

const EVIDENCE_REF: SignalEvidenceRef = {
  refId: "sit:1",
  situationType: "ASSET_MOVE",
  subjectKey: "AAPL",
  direction: "POSITIVE",
  importanceBand: "HIGH",
  confidenceScore: 80,
  window: null,
  role: "PRIMARY",
  evidenceFamilies: ["market"],
  conflictCount: 0,
  observedAt: "2026-08-19T10:00:00.000Z",
  effectiveAt: "2026-08-19T09:00:00.000Z",
  isSimulated: false,
  provenance: "LIVE",
  supportStatus: "SUPPORTING",
  reasonCode: "supporting:primary",
};

function buildSignal(overrides: Partial<WavjorSignal> = {}): WavjorSignal {
  return {
    signalId: "sig:asset:AAPL",
    entityType: "asset",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: [],
    strength: { score: 72, band: "STRONG", components: [] },
    actionDirection: "WATCH",
    actionReasons: [],
    relevance: {
      tier: "NONE",
      positionWeightPercent: null,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: false,
      reasons: [],
    },
    timeHorizon: "MEDIUM",
    horizonReasons: [],
    review: {
      reviewAfterDays: 30,
      reviewAt: "2026-09-18T10:00:00.000Z",
      basis: "HORIZON_DEFAULT",
      catalystRefId: null,
      reasons: [],
    },
    invalidationConditions: [],
    evidence: [EVIDENCE_REF],
    freshness: "FRESH",
    freshnessReasons: [],
    provenance: "LIVE",
    isSimulated: false,
    compliance: { actionEligible: true, reasons: [] },
    lifecycle: "ACTIVE",
    createdAt: "2026-08-10T10:00:00.000Z",
    updatedAt: "2026-08-19T10:00:00.000Z",
    cause: null,
    ...overrides,
  };
}

describe("compareLegacySignalToShadowSetupState", () => {
  const evaluatedAt = "2026-08-19T12:00:00.000Z";

  it("reports equivalent when the shadow state was itself derived from the same legacy signal", () => {
    const signal = buildSignal();
    const shadow = toSetupState(signal, evaluatedAt);
    const result = compareLegacySignalToShadowSetupState(signal, shadow, evaluatedAt);
    expect(result.equivalent).toBe(true);
    expect(result.mismatchedFields).toEqual([]);
  });

  it("reports equivalent even when the legacy signal's PERSONAL fields differ (different user)", () => {
    const shadow = toSetupState(buildSignal(), evaluatedAt);
    const differentUsersSignal = buildSignal({
      actionDirection: "CONSIDER_REDUCING_RISK",
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 40,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
    });
    const result = compareLegacySignalToShadowSetupState(differentUsersSignal, shadow, evaluatedAt);
    expect(result.equivalent).toBe(true);
  });

  it("reports a mismatch when market truth genuinely differs", () => {
    const shadow = toSetupState(buildSignal(), evaluatedAt);
    const genuinelyDifferentSignal = buildSignal({ direction: "NEGATIVE" });
    const result = compareLegacySignalToShadowSetupState(
      genuinelyDifferentSignal,
      shadow,
      evaluatedAt,
    );
    expect(result.equivalent).toBe(false);
    expect(result.mismatchedFields).toContain("direction");
  });
});
