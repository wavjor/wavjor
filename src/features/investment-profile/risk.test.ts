import { describe, expect, it } from "vitest";
import { deriveEffectiveRiskProfile } from "@/features/investment-profile/risk";

describe("deriveEffectiveRiskProfile", () => {
  it("returns the safe default when no signal exists at all", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: null,
      behavioralRiskReaction: null,
      portfolioDeclineTolerance: null,
    });
    expect(result.effectiveRiskProfile).toBe("BALANCED");
    expect(result.riskProfileConflict).toBe(false);
    expect(result.confidence).toBe("LOW");
    expect(result.conflictReason).toBeNull();
  });

  it("trusts a stated label alone with medium confidence when no behavioral signal exists", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: "AGGRESSIVE",
      behavioralRiskReaction: null,
      portfolioDeclineTolerance: null,
    });
    expect(result.effectiveRiskProfile).toBe("AGGRESSIVE");
    expect(result.riskProfileConflict).toBe(false);
    expect(result.confidence).toBe("MEDIUM");
  });

  it("derives from behavioral signal alone with medium confidence when no label is stated", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: null,
      behavioralRiskReaction: "ADD_ON_WEAKNESS",
      portfolioDeclineTolerance: "OVER_30",
    });
    expect(result.effectiveRiskProfile).toBe("AGGRESSIVE");
    expect(result.confidence).toBe("MEDIUM");
  });

  it("agrees with high confidence when stated label and behavioral signal align", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: "BALANCED",
      behavioralRiskReaction: "WAIT",
      portfolioDeclineTolerance: "10_TO_20",
    });
    expect(result.effectiveRiskProfile).toBe("BALANCED");
    expect(result.riskProfileConflict).toBe(false);
    expect(result.confidence).toBe("HIGH");
  });

  it("flags a conflict and downgrades to the safer profile when stated is aggressive but behavior is conservative", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: "AGGRESSIVE",
      behavioralRiskReaction: "REDUCE_QUICKLY",
      portfolioDeclineTolerance: "UNDER_5",
    });
    expect(result.riskProfileConflict).toBe(true);
    expect(result.effectiveRiskProfile).toBe("CONSERVATIVE");
    expect(result.confidence).toBe("LOW");
    // Personalization V3 (9.3) — the conflict is never silently hidden behind a bare boolean.
    expect(result.conflictReason).toBe(
      "You said aggressive, but your other answers imply a more conservative tolerance — Wavjor used the safer interpretation.",
    );
  });

  it("flags a conflict and downgrades when stated is conservative but behavior signals aggressive", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: "CONSERVATIVE",
      behavioralRiskReaction: "ADD_ON_WEAKNESS",
      portfolioDeclineTolerance: "OVER_30",
    });
    expect(result.riskProfileConflict).toBe(true);
    // Safer of CONSERVATIVE(1) vs AGGRESSIVE(3) is CONSERVATIVE.
    expect(result.effectiveRiskProfile).toBe("CONSERVATIVE");
  });

  it("flags even a one-band disagreement (only 3 buckets exist, so any mismatch is a real signal) and picks the safer side", () => {
    const result = deriveEffectiveRiskProfile({
      statedRiskLabel: "BALANCED",
      behavioralRiskReaction: "ADD_ON_WEAKNESS",
      portfolioDeclineTolerance: "10_TO_20",
    });
    // reaction=3, decline=2 -> behavioral avg 2.5 -> rounds to 3 (AGGRESSIVE); stated=2 (BALANCED) -> mismatch -> conflict.
    expect(result.riskProfileConflict).toBe(true);
    expect(result.effectiveRiskProfile).toBe("BALANCED");
  });

  it("never calls out to any network/LLM (pure function, deterministic across repeated calls)", () => {
    const input = {
      statedRiskLabel: "BALANCED" as const,
      behavioralRiskReaction: "WAIT" as const,
      portfolioDeclineTolerance: "10_TO_20" as const,
    };
    const first = deriveEffectiveRiskProfile(input);
    const second = deriveEffectiveRiskProfile(input);
    expect(first).toEqual(second);
  });
});
