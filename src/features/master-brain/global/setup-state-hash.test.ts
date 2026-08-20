import { describe, expect, it } from "vitest";
import { computeSetupStateHash } from "@/features/master-brain/global/setup-state-hash";
import type { CanonicalEvidence } from "@/features/master-brain/evidence/types";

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

function buildSemanticInput(overrides: Partial<Parameters<typeof computeSetupStateHash>[0]> = {}) {
  return {
    setupId: "sig:asset:AAPL",
    symbol: "AAPL",
    direction: "POSITIVE" as const,
    strengthScore: 70,
    strengthBand: "STRONG" as const,
    timeHorizon: "MEDIUM" as const,
    invalidationConditionTypes: ["MOMENTUM_SUPPORT_LOST"],
    provenance: "LIVE" as const,
    evidenceInformationFamilies: [],
    evidence: [buildEvidence()],
    ...overrides,
  };
}

describe("computeSetupStateHash", () => {
  it("is deterministic — same semantic input always produces the same hash", () => {
    const input = buildSemanticInput();
    expect(computeSetupStateHash(input)).toBe(computeSetupStateHash(input));
  });

  it("is stable across two independently-built but semantically identical inputs", () => {
    expect(computeSetupStateHash(buildSemanticInput())).toBe(
      computeSetupStateHash(buildSemanticInput()),
    );
  });

  it("is unaffected by evidence array ORDERING (semantic set, not order, matters)", () => {
    const a = buildEvidence({ evidenceId: "e1" });
    const b = buildEvidence({ evidenceId: "e2" });
    const forward = computeSetupStateHash(buildSemanticInput({ evidence: [a, b] }));
    const reversed = computeSetupStateHash(buildSemanticInput({ evidence: [b, a] }));
    expect(forward).toBe(reversed);
  });

  it("is unaffected by each evidence item's own observedAt/effectiveAt timestamps", () => {
    const withOneTimestamp = buildSemanticInput({
      evidence: [buildEvidence({ observedAt: "2026-08-19T10:00:00.000Z" })],
    });
    const withDifferentTimestamp = buildSemanticInput({
      evidence: [buildEvidence({ observedAt: "2026-08-19T11:30:00.000Z" })],
    });
    expect(computeSetupStateHash(withOneTimestamp)).toBe(
      computeSetupStateHash(withDifferentTimestamp),
    );
  });

  it("produces a DIFFERENT hash when direction genuinely differs", () => {
    const positive = computeSetupStateHash(buildSemanticInput({ direction: "POSITIVE" }));
    const negative = computeSetupStateHash(buildSemanticInput({ direction: "NEGATIVE" }));
    expect(positive).not.toBe(negative);
  });

  it("produces a DIFFERENT hash when the evidence SET genuinely differs", () => {
    const withOne = computeSetupStateHash(
      buildSemanticInput({ evidence: [buildEvidence({ evidenceId: "e1" })] }),
    );
    const withTwo = computeSetupStateHash(
      buildSemanticInput({
        evidence: [buildEvidence({ evidenceId: "e1" }), buildEvidence({ evidenceId: "e2" })],
      }),
    );
    expect(withOne).not.toBe(withTwo);
  });

  it("produces a DIFFERENT hash for a different symbol with otherwise identical fields", () => {
    const aapl = computeSetupStateHash(
      buildSemanticInput({ setupId: "sig:asset:AAPL", symbol: "AAPL" }),
    );
    const msft = computeSetupStateHash(
      buildSemanticInput({ setupId: "sig:asset:MSFT", symbol: "MSFT" }),
    );
    expect(aapl).not.toBe(msft);
  });
});
