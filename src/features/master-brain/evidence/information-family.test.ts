import { describe, expect, it } from "vitest";
import {
  distinctInformationFamilies,
  informationFamilyFor,
} from "@/features/master-brain/evidence/information-family";
import type { CanonicalEvidence } from "@/features/master-brain/evidence/types";

function buildEvidence(overrides: Partial<CanonicalEvidence> = {}): CanonicalEvidence {
  return {
    evidenceId: "e1",
    sourceRef: "src:1",
    semanticCategory: "PRICE_MOMENTUM",
    informationFamily: "MOMENTUM",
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

describe("informationFamilyFor", () => {
  it("maps RSI/MACD-style momentum categories to the MOMENTUM family", () => {
    expect(informationFamilyFor("PRICE_MOMENTUM")).toBe("MOMENTUM");
  });

  it("returns null for null input, never a guessed default", () => {
    expect(informationFamilyFor(null)).toBeNull();
  });

  it("PORTFOLIO_PERSONAL has no market information family — never coerced into one", () => {
    expect(informationFamilyFor("PORTFOLIO_PERSONAL")).toBeNull();
  });
});

describe("distinctInformationFamilies", () => {
  it("collapses two same-family evidence items (e.g. RSI + MACD) into ONE family, not two independent confirmations", () => {
    const rsi = buildEvidence({ evidenceId: "rsi", informationFamily: "MOMENTUM" });
    const macd = buildEvidence({ evidenceId: "macd", informationFamily: "MOMENTUM" });
    expect(distinctInformationFamilies([rsi, macd]).size).toBe(1);
  });

  it("counts genuinely different families separately", () => {
    const momentum = buildEvidence({ informationFamily: "MOMENTUM" });
    const fundamentals = buildEvidence({ informationFamily: "FUNDAMENTALS" });
    expect(distinctInformationFamilies([momentum, fundamentals]).size).toBe(2);
  });

  it("excludes evidence with no known family (null) rather than counting it as its own family", () => {
    const known = buildEvidence({ informationFamily: "MOMENTUM" });
    const unknown = buildEvidence({ informationFamily: null, semanticCategory: null });
    expect(distinctInformationFamilies([known, unknown]).size).toBe(1);
  });
});
