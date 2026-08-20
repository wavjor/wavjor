import { describe, expect, it } from "vitest";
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
    directionReasons: ["direction:dominant-positive-weight"],
    strength: { score: 72, band: "STRONG", components: ["component:evidence-count=3"] },
    actionDirection: "WATCH",
    actionReasons: ["action:no-position-held"],
    relevance: {
      tier: "NONE",
      positionWeightPercent: null,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: false,
      reasons: [],
    },
    timeHorizon: "MEDIUM",
    horizonReasons: ["horizon:default-for-momentum"],
    review: {
      reviewAfterDays: 30,
      reviewAt: "2026-09-18T10:00:00.000Z",
      basis: "HORIZON_DEFAULT",
      catalystRefId: null,
      reasons: ["review-earlier-if-invalidation-triggered"],
    },
    invalidationConditions: [
      {
        type: "MOMENTUM_SUPPORT_LOST",
        evidenceRefIds: ["sit:1"],
        params: { windowDays: 10 },
        reasonCode: "invalidation:momentum-support-lost",
      },
    ],
    evidence: [EVIDENCE_REF],
    freshness: "FRESH",
    freshnessReasons: ["freshness:evidence-within-fresh-window"],
    provenance: "LIVE",
    isSimulated: false,
    compliance: { actionEligible: true, reasons: ["compliance:eligible"] },
    lifecycle: "ACTIVE",
    createdAt: "2026-08-10T10:00:00.000Z",
    updatedAt: "2026-08-19T10:00:00.000Z",
    cause: null,
    ...overrides,
  };
}

describe("toSetupState — user-invariance equivalence proof", () => {
  it("produces byte-for-byte identical SetupState for two signals that differ ONLY in personal fields", () => {
    // "User A": holds nothing, WATCH.
    const userASignal = buildSignal();

    // "User B": holds a large position, CONSIDER_REDUCING_RISK, different
    // relevance/actionReasons/lifecycle — every personal-layer field
    // differs, market-truth fields are identical.
    const userBSignal = buildSignal({
      actionDirection: "CONSIDER_REDUCING_RISK",
      actionReasons: ["action:overweight-position"],
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 35,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: ["relevance:overweight"],
      },
      lifecycle: "STRENGTHENING",
    });

    const evaluatedAt = "2026-08-19T12:00:00.000Z";
    const stateA = toSetupState(userASignal, evaluatedAt);
    const stateB = toSetupState(userBSignal, evaluatedAt);

    expect(stateA).toEqual(stateB);
  });

  it("does NOT carry over actionDirection, relevance, or lifecycle from the legacy signal", () => {
    const signal = buildSignal();
    const state = toSetupState(signal, "2026-08-19T12:00:00.000Z");

    expect(state).not.toHaveProperty("actionDirection");
    expect(state).not.toHaveProperty("relevance");
    expect(state).not.toHaveProperty("lifecycle");
  });

  it("carries over the market-truth fields verbatim", () => {
    const signal = buildSignal();
    const state = toSetupState(signal, "2026-08-19T12:00:00.000Z");

    expect(state.symbol).toBe("AAPL");
    expect(state.direction).toBe("POSITIVE");
    expect(state.strengthScore).toBe(72);
    expect(state.strengthBand).toBe("STRONG");
    expect(state.timeHorizon).toBe("MEDIUM");
    expect(state.invalidationConditionTypes).toEqual(["MOMENTUM_SUPPORT_LOST"]);
  });

  it("degrades reliability for simulated evidence", () => {
    const signal = buildSignal({ isSimulated: true });
    const state = toSetupState(signal, "2026-08-19T12:00:00.000Z");
    expect(state.reliability.degradedBy).toContain("SIMULATED_PROVIDER_DATA");
    expect(state.reliability.band).not.toBe("HIGH");
  });

  it("degrades reliability for stale freshness", () => {
    const signal = buildSignal({ freshness: "STALE" });
    const state = toSetupState(signal, "2026-08-19T12:00:00.000Z");
    expect(state.reliability.degradedBy).toContain("STALE_INPUT");
  });
});
