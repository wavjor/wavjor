import { describe, expect, it } from "vitest";
import { runShadowEquivalenceHarness } from "@/features/master-brain/shadow/setup-state-comparison";
import { toSetupState } from "@/features/master-brain/adapters/signal-engine-adapter";
import type { SignalEvidenceRef, WavjorSignal } from "@/features/signal-engine/types";

/**
 * Fixtures per §2.9 — no external provider calls anywhere in this file;
 * every signal is a hand-built, deterministic literal.
 */

function buildEvidenceRef(overrides: Partial<SignalEvidenceRef> = {}): SignalEvidenceRef {
  return {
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
    ...overrides,
  };
}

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
    evidence: [buildEvidenceRef()],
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

const EVALUATED_AT = "2026-08-19T12:00:00.000Z";

describe("runShadowEquivalenceHarness — fixtures", () => {
  it("bullish setup: all invariant fields equivalent, lifecycle intentionally excluded", () => {
    const signal = buildSignal({
      direction: "POSITIVE",
      strength: { score: 80, band: "STRONG", components: [] },
    });
    const result = runShadowEquivalenceHarness(signal, EVALUATED_AT);
    expect(result.overall).toBe("EQUIVALENT");
    const lifecycle = result.fields.find((f) => f.field === "lifecycle");
    expect(lifecycle?.status).toBe("INTENTIONALLY_EXCLUDED");
  });

  it("bearish setup: equivalent", () => {
    const signal = buildSignal({
      direction: "NEGATIVE",
      strength: { score: 65, band: "MODERATE", components: [] },
      evidence: [buildEvidenceRef({ direction: "NEGATIVE" })],
    });
    expect(runShadowEquivalenceHarness(signal, EVALUATED_AT).overall).toBe("EQUIVALENT");
  });

  it("neutral/weak setup: equivalent", () => {
    const signal = buildSignal({
      direction: "NEUTRAL",
      strength: { score: 20, band: "WEAK", components: [] },
    });
    expect(runShadowEquivalenceHarness(signal, EVALUATED_AT).overall).toBe("EQUIVALENT");
  });

  it("stale data: equivalent (freshness field compares data-availability, not staleness itself)", () => {
    const signal = buildSignal({ freshness: "STALE" });
    const result = runShadowEquivalenceHarness(signal, EVALUATED_AT);
    expect(result.overall).toBe("EQUIVALENT");
  });

  it("partial evidence (single ref, INSUFFICIENT_EVIDENCE direction): equivalent", () => {
    const signal = buildSignal({
      direction: "INSUFFICIENT_EVIDENCE",
      strength: { score: 0, band: "NONE", components: [] },
      evidence: [buildEvidenceRef({ supportStatus: "NON_DIRECTIONAL", direction: "UNKNOWN" })],
    });
    expect(runShadowEquivalenceHarness(signal, EVALUATED_AT).overall).toBe("EQUIVALENT");
  });

  it("simulated/degraded data: equivalent on invariant fields, reliability degraded separately (not part of the harness's compared fields)", () => {
    const signal = buildSignal({
      isSimulated: true,
      evidence: [buildEvidenceRef({ isSimulated: true })],
    });
    const result = runShadowEquivalenceHarness(signal, EVALUATED_AT);
    expect(result.overall).toBe("EQUIVALENT");
    const derived = toSetupState(signal, EVALUATED_AT);
    expect(derived.reliability.degradedBy).toContain("SIMULATED_PROVIDER_DATA");
  });

  it("conflicting evidence (two refs, opposite directions): equivalent on invariant fields", () => {
    const signal = buildSignal({
      evidence: [
        buildEvidenceRef({ refId: "sit:1", direction: "POSITIVE" }),
        buildEvidenceRef({ refId: "sit:2", direction: "NEGATIVE" }),
      ],
    });
    expect(runShadowEquivalenceHarness(signal, EVALUATED_AT).overall).toBe("EQUIVALENT");
  });

  it("reports a MISMATCH with a field-level reason when comparing against a genuinely stale shadow record", () => {
    const signal = buildSignal();
    const staleShadow = toSetupState(buildSignal({ direction: "NEGATIVE" }), EVALUATED_AT);
    const result = runShadowEquivalenceHarness(signal, EVALUATED_AT, staleShadow);

    expect(result.overall).toBe("MISMATCH");
    const directionField = result.fields.find((f) => f.field === "direction");
    expect(directionField?.status).toBe("MISMATCH");
    expect(directionField?.reason).toMatch(/legacy=POSITIVE canonical=NEGATIVE/);
  });

  it("lifecycle is always INTENTIONALLY_EXCLUDED, never EQUIVALENT or MISMATCH", () => {
    const signal = buildSignal({ lifecycle: "STRENGTHENING" });
    const result = runShadowEquivalenceHarness(signal, EVALUATED_AT);
    const lifecycle = result.fields.find((f) => f.field === "lifecycle");
    expect(lifecycle?.status).toBe("INTENTIONALLY_EXCLUDED");
    expect(lifecycle?.status).not.toBe("EQUIVALENT");
    expect(lifecycle?.status).not.toBe("MISMATCH");
  });
});
