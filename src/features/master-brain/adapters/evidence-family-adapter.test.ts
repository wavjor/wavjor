import { describe, expect, it } from "vitest";
import {
  toDedupGroupId,
  toProvenanceClass,
  toSemanticEvidenceCategory,
} from "@/features/master-brain/adapters/evidence-family-adapter";

describe("toProvenanceClass — FusionEvidenceFamily -> ProvenanceClass", () => {
  it.each([
    ["market", "MARKET"],
    ["volume", "VOLUME"],
    ["company", "COMPANY"],
    ["event", "EVENT"],
    ["macro", "MACRO"],
    ["sector", "SECTOR"],
    ["relationship", "RELATIONSHIP"],
    ["signal", "SIGNAL"],
  ] as const)("%s -> %s", (fusionFamily, expected) => {
    expect(toProvenanceClass(fusionFamily)).toBe(expected);
  });
});

describe("toSemanticEvidenceCategory — Evidence Engine's EvidenceFamily -> canonical category", () => {
  it("is a pure rename, same value in and out", () => {
    expect(toSemanticEvidenceCategory("PRICE_MOMENTUM")).toBe("PRICE_MOMENTUM");
    expect(toSemanticEvidenceCategory("PORTFOLIO_PERSONAL")).toBe("PORTFOLIO_PERSONAL");
  });
});

describe("toDedupGroupId — Research Engine's EvidenceFamily -> EvidenceDedupGroupId", () => {
  it("extracts familyId as the canonical dedup group id", () => {
    const family = {
      familyId: "fam:abc123",
      canonicalEvidenceId: "ev:1",
      memberEvidenceIds: ["ev:1", "ev:2"],
      reason: "identical-fingerprint" as const,
      canonicalSelectionReason: "evidentiary-first",
      contributesIndependentSource: true,
    };
    expect(toDedupGroupId(family)).toBe("fam:abc123");
  });
});
