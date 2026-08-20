import { describe, expect, it } from "vitest";
import {
  classifySetupPresentationTier,
  isEligibleSetupCandidate,
} from "@/features/master-brain/adapters/opportunities-adapter";
import type { SetupState } from "@/features/master-brain/global/types";

function buildSetupState(overrides: Partial<SetupState> = {}): SetupState {
  return {
    setupId: "sig:asset:AAPL",
    symbol: "AAPL",
    direction: "POSITIVE",
    directionReasons: [],
    strengthScore: 70,
    strengthBand: "STRONG",
    timeHorizon: "MEDIUM",
    invalidationConditionTypes: [],
    evidence: [],
    provenance: "LIVE",
    evidenceInformationFamilies: [],
    stateHash: "hash",
    freshness: {
      evaluatedAt: "x",
      latestObservationAt: "x",
      ageMinutes: 5,
      expectedCadenceMinutes: 15,
      state: "FRESH",
      dataAvailability: "AVAILABLE",
      reasons: [],
    },
    reliability: { band: "HIGH", degradedBy: [] },
    point: { effectiveAt: null, ingestedAt: "x", evaluatedAt: "x" },
    version: {
      schemaVersion: 1,
      engine: "test",
      engineVersion: 1,
      evaluatedAt: "x",
      sourceStateIds: [],
      supersedesStateId: null,
    },
    ...overrides,
  };
}

describe("classifySetupPresentationTier", () => {
  it("STRONG setups are PRIMARY", () => {
    expect(classifySetupPresentationTier(buildSetupState({ strengthBand: "STRONG" }))).toBe(
      "PRIMARY",
    );
  });

  it.each(["MODERATE", "WEAK", "NONE"] as const)("%s setups are EARLY_SIGNAL", (band) => {
    expect(classifySetupPresentationTier(buildSetupState({ strengthBand: band }))).toBe(
      "EARLY_SIGNAL",
    );
  });

  it("never invents a third tier", () => {
    const tiers = new Set(
      (["NONE", "WEAK", "MODERATE", "STRONG"] as const).map((band) =>
        classifySetupPresentationTier(buildSetupState({ strengthBand: band })),
      ),
    );
    expect(tiers).toEqual(new Set(["PRIMARY", "EARLY_SIGNAL"]));
  });
});

describe("isEligibleSetupCandidate", () => {
  it("a live, reliable, fresh setup is eligible", () => {
    expect(isEligibleSetupCandidate(buildSetupState())).toBe(true);
  });

  it.each(["MOCK", "FALLBACK", "ILLUSTRATIVE"] as const)(
    "a %s-provenance setup is never eligible",
    (provenance) => {
      expect(isEligibleSetupCandidate(buildSetupState({ provenance }))).toBe(false);
    },
  );

  it("an UNRELIABLE setup is not eligible", () => {
    expect(
      isEligibleSetupCandidate(
        buildSetupState({
          reliability: { band: "UNRELIABLE", degradedBy: ["SIMULATED_PROVIDER_DATA"] },
        }),
      ),
    ).toBe(false);
  });

  it("a STALE setup is not eligible", () => {
    expect(
      isEligibleSetupCandidate(
        buildSetupState({
          freshness: {
            evaluatedAt: "x",
            latestObservationAt: "x",
            ageMinutes: 999,
            expectedCadenceMinutes: 15,
            state: "STALE",
            dataAvailability: "AVAILABLE",
            reasons: [],
          },
        }),
      ),
    ).toBe(false);
  });

  it("a CACHED_LIVE, HIGH-reliability, FRESH setup remains eligible (never over-rejects real data)", () => {
    expect(isEligibleSetupCandidate(buildSetupState({ provenance: "CACHED_LIVE" }))).toBe(true);
  });
});
