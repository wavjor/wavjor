import { describe, expect, it } from "vitest";
import { fromPersonalContext } from "@/features/evidence-engine/adapters/personal-evidence";
import {
  buildDecisionUserProfile,
  buildPersonalRelevanceAssessment,
  FIXTURE_NOW,
} from "@/features/evidence-engine/test-fixtures";

describe("fromPersonalContext", () => {
  it("always emits an ownership item with NEUTRAL direction", () => {
    const items = fromPersonalContext(buildPersonalRelevanceAssessment(), "NVDA", FIXTURE_NOW);
    const ownership = items.find((item) => item.kind === "ownership");
    expect(ownership).toBeDefined();
    expect(ownership?.direction).toBe("NEUTRAL");
  });

  it("emits a SUPPORTIVE risk_alignment item when ALIGNED", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ riskAlignment: "ALIGNED" }),
      "NVDA",
      FIXTURE_NOW,
    );
    expect(items.find((item) => item.kind === "risk_alignment")?.direction).toBe("SUPPORTIVE");
  });

  it("emits a CONTRADICTORY risk_alignment item when NOT_ALIGNED", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }),
      "NVDA",
      FIXTURE_NOW,
    );
    expect(items.find((item) => item.kind === "risk_alignment")?.direction).toBe("CONTRADICTORY");
  });

  it("omits risk_alignment entirely when UNKNOWN — never guessed", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ riskAlignment: "UNKNOWN" }),
      "NVDA",
      FIXTURE_NOW,
    );
    expect(items.find((item) => item.kind === "risk_alignment")).toBeUndefined();
  });

  it("omits horizon_alignment entirely when UNKNOWN", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ horizonAlignment: "UNKNOWN" }),
      "NVDA",
      FIXTURE_NOW,
    );
    expect(items.find((item) => item.kind === "horizon_alignment")).toBeUndefined();
  });

  it("emits concentration_fit only when held, over 25% weight, and profile is not CONCENTRATED-comfortable", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 30 }),
      "NVDA",
      FIXTURE_NOW,
      buildDecisionUserProfile({ concentrationTolerance: "MODERATE" }),
    );
    const concentration = items.find((item) => item.kind === "concentration_fit");
    expect(concentration).toBeDefined();
    expect(concentration?.direction).toBe("CONTRADICTORY");
  });

  it("does not emit concentration_fit when the user says they're comfortable being concentrated", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 30 }),
      "NVDA",
      FIXTURE_NOW,
      buildDecisionUserProfile({ concentrationTolerance: "CONCENTRATED" }),
    );
    expect(items.find((item) => item.kind === "concentration_fit")).toBeUndefined();
  });

  it("does not emit concentration_fit under the 25% threshold", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 10 }),
      "NVDA",
      FIXTURE_NOW,
      buildDecisionUserProfile({ concentrationTolerance: "MODERATE" }),
    );
    expect(items.find((item) => item.kind === "concentration_fit")).toBeUndefined();
  });

  it("does not emit concentration_fit when no decision profile is supplied", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 40 }),
      "NVDA",
      FIXTURE_NOW,
    );
    expect(items.find((item) => item.kind === "concentration_fit")).toBeUndefined();
  });

  it("never produces a duplicate id between risk_alignment and concentration_fit for the same asset", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment({
        isHeld: true,
        portfolioWeightPercent: 40,
        riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
      }),
      "NVDA",
      FIXTURE_NOW,
      buildDecisionUserProfile({ concentrationTolerance: "MODERATE" }),
    );
    const ids = items.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps every item's family as PORTFOLIO_PERSONAL and scope PERSONAL", () => {
    const items = fromPersonalContext(
      buildPersonalRelevanceAssessment(),
      "NVDA",
      FIXTURE_NOW,
      buildDecisionUserProfile(),
    );
    for (const item of items) {
      expect(item.family).toBe("PORTFOLIO_PERSONAL");
      expect(item.scope).toBe("PERSONAL");
    }
  });
});
