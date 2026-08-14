import { describe, expect, it } from "vitest";
import { computeSizingGuidance } from "@/features/position-sizing/service";
import type { SizingInput } from "@/features/position-sizing/types";

function baseInput(overrides: Partial<SizingInput> = {}): SizingInput {
  return {
    action: "CONSIDER_BUYING",
    owned: false,
    currentPositionWeightPercent: null,
    deployableCapitalStatus: "KNOWN",
    deployableCapital: 10000,
    riskAlignment: "ALIGNED",
    setupQualityBand: "HIGH_QUALITY",
    humanActionConfidence: "HIGH",
    urgency: "LOW",
    isConcentrationActive: false,
    volatilityBand: "NORMAL",
    concentrationCeilingPercent: 20,
    liquidityConstraint: null,
    ...overrides,
  };
}

describe("computeSizingGuidance — eligibility", () => {
  it("WAIT/HOLD/STAY_AWAY/CONSIDER_SELLING/NO_ACTION_NEEDED are NOT_APPLICABLE_FOR_ACTION", () => {
    for (const action of ["WAIT", "HOLD", "STAY_AWAY", "CONSIDER_SELLING", "NO_ACTION_NEEDED"] as const) {
      const guidance = computeSizingGuidance(baseInput({ action }));
      expect(guidance.availability).toBe("NOT_APPLICABLE_FOR_ACTION");
    }
  });
});

describe("computeSizingGuidance — capital states (Buy/Add)", () => {
  it("KNOWN positive capital + strong setup + high confidence -> MEANINGFUL", () => {
    const guidance = computeSizingGuidance(baseInput());
    expect(guidance).toMatchObject({ availability: "AVAILABLE", direction: "INCREASE", band: "MEANINGFUL" });
  });

  it("explicit ZERO capital never suggests positive allocation", () => {
    const guidance = computeSizingGuidance(baseInput({ deployableCapital: 0 }));
    expect(guidance).toMatchObject({ availability: "AVAILABLE", direction: "INCREASE", band: "DO_NOT_INCREASE" });
  });

  it("UNKNOWN capital status returns unavailable, never a fabricated band", () => {
    const guidance = computeSizingGuidance(baseInput({ deployableCapitalStatus: "UNKNOWN", deployableCapital: null }));
    expect(guidance.availability).toBe("UNAVAILABLE_CAPITAL_UNKNOWN");
  });

  it("PARTIAL capital status returns unavailable", () => {
    const guidance = computeSizingGuidance(baseInput({ deployableCapitalStatus: "PARTIAL", deployableCapital: null }));
    expect(guidance.availability).toBe("UNAVAILABLE_CAPITAL_UNKNOWN");
  });

  it("STALE capital status returns unavailable — same principle as UNKNOWN, never a stale-but-confident band", () => {
    const guidance = computeSizingGuidance(baseInput({ deployableCapitalStatus: "STALE" }));
    expect(guidance.availability).toBe("UNAVAILABLE_CAPITAL_UNKNOWN");
  });

  it("CONSIDER_REDUCING never reads capital at all — unknown capital doesn't block a reduce band", () => {
    const guidance = computeSizingGuidance(
      baseInput({
        action: "CONSIDER_REDUCING",
        owned: true,
        currentPositionWeightPercent: 15,
        deployableCapitalStatus: "UNKNOWN",
        deployableCapital: null,
        urgency: "HIGH",
      }),
    );
    expect(guidance).toMatchObject({ availability: "AVAILABLE", direction: "DECREASE", band: "MODERATE_REDUCTION" });
  });
});

describe("computeSizingGuidance — concentration guard", () => {
  it("an active portfolio concentration finding forces DO_NOT_INCREASE regardless of setup quality", () => {
    const guidance = computeSizingGuidance(baseInput({ isConcentrationActive: true }));
    expect(guidance).toMatchObject({ availability: "AVAILABLE", direction: "INCREASE", band: "DO_NOT_INCREASE" });
  });

  it("an owned position already at/above the high-exposure threshold forces DO_NOT_INCREASE even to Add", () => {
    const guidance = computeSizingGuidance(
      baseInput({ action: "CONSIDER_ADDING", owned: true, currentPositionWeightPercent: 25 }),
    );
    expect(guidance).toMatchObject({ band: "DO_NOT_INCREASE" });
  });

  it("a low-concentration position with no active finding gets normal sizing", () => {
    const guidance = computeSizingGuidance(
      baseInput({ action: "CONSIDER_ADDING", owned: true, currentPositionWeightPercent: 5 }),
    );
    expect(guidance).toMatchObject({ band: "MEANINGFUL" });
  });

  it("a user with SMALL_POSITIONS comfort gets a lower concentration ceiling than the default", () => {
    const guidance = computeSizingGuidance(
      baseInput({
        action: "CONSIDER_ADDING",
        owned: true,
        currentPositionWeightPercent: 15, // below the default 20% ceiling...
        concentrationCeilingPercent: 12, // ...but above THIS user's personalized ceiling
      }),
    );
    expect(guidance).toMatchObject({ band: "DO_NOT_INCREASE" });
  });

  it("a user with CONCENTRATED comfort tolerates a higher weight before the guard fires", () => {
    const guidance = computeSizingGuidance(
      baseInput({
        action: "CONSIDER_ADDING",
        owned: true,
        currentPositionWeightPercent: 25, // above the default 20%...
        concentrationCeilingPercent: 35, // ...but within THIS user's personalized ceiling
      }),
    );
    expect(guidance).toMatchObject({ band: "MEANINGFUL" });
  });
});

describe("computeSizingGuidance — liquidity constraint", () => {
  it("a stated near-term liquidity need downgrades an increase band by one tier", () => {
    const guidance = computeSizingGuidance(baseInput({ liquidityConstraint: "SOON" }));
    expect(guidance).toMatchObject({ band: "MODERATE" });
  });

  it("POSSIBLY/LONGER_TERM/unstated liquidity needs never downgrade (no invented policy for an unspecified preference)", () => {
    for (const liquidityConstraint of ["POSSIBLY", "LONGER_TERM", null] as const) {
      const guidance = computeSizingGuidance(baseInput({ liquidityConstraint }));
      expect(guidance).toMatchObject({ band: "MEANINGFUL" });
    }
  });
});

describe("computeSizingGuidance — risk fit and volatility", () => {
  it("risk mismatch downgrades one tier", () => {
    const guidance = computeSizingGuidance(baseInput({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }));
    expect(guidance).toMatchObject({ band: "MODERATE" });
  });

  it("high volatility downgrades one tier", () => {
    const guidance = computeSizingGuidance(baseInput({ volatilityBand: "HIGH" }));
    expect(guidance).toMatchObject({ band: "MODERATE" });
  });

  it("risk mismatch AND high volatility compound (two downgrades)", () => {
    const guidance = computeSizingGuidance(
      baseInput({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE", volatilityBand: "HIGH" }),
    );
    expect(guidance).toMatchObject({ band: "SMALL" });
  });

  it("missing volatility data never fabricates a downgrade", () => {
    const guidance = computeSizingGuidance(baseInput({ volatilityBand: null }));
    expect(guidance).toMatchObject({ band: "MEANINGFUL" });
  });

  it("weak confidence caps the band at SMALL even with a strong setup label absent", () => {
    const guidance = computeSizingGuidance(
      baseInput({ setupQualityBand: "EARLY_SETUP", humanActionConfidence: "LOW" }),
    );
    expect(guidance).toMatchObject({ band: "SMALL" });
  });

  it("a weak, risky, volatile setup downgrades all the way to DO_NOT_INCREASE, never a negative/invalid band", () => {
    const guidance = computeSizingGuidance(
      baseInput({
        setupQualityBand: "EARLY_SETUP",
        humanActionConfidence: "LOW",
        riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
        volatilityBand: "HIGH",
      }),
    );
    expect(guidance).toMatchObject({ band: "DO_NOT_INCREASE" });
  });
});

describe("computeSizingGuidance — reduce urgency", () => {
  it("CRITICAL urgency -> MEANINGFUL_REDUCTION", () => {
    const guidance = computeSizingGuidance(
      baseInput({ action: "CONSIDER_REDUCING", owned: true, currentPositionWeightPercent: 20, urgency: "CRITICAL" }),
    );
    expect(guidance).toMatchObject({ band: "MEANINGFUL_REDUCTION" });
  });

  it("LOW urgency -> SMALL_REDUCTION", () => {
    const guidance = computeSizingGuidance(
      baseInput({ action: "CONSIDER_REDUCING", owned: true, currentPositionWeightPercent: 20, urgency: "LOW" }),
    );
    expect(guidance).toMatchObject({ band: "SMALL_REDUCTION" });
  });
});

describe("computeSizingGuidance — no false precision", () => {
  it("every AVAILABLE result is a qualitative band, never a numeric dollar/share field", () => {
    const guidance = computeSizingGuidance(baseInput());
    expect(guidance).not.toHaveProperty("dollars");
    expect(guidance).not.toHaveProperty("shares");
    expect(guidance).not.toHaveProperty("amount");
    if (guidance.availability === "AVAILABLE") {
      expect(typeof guidance.band).toBe("string");
    }
  });
});
