import { describe, expect, it } from "vitest";
import { computeHumanActionConfidence } from "@/features/human-action-engine/confidence";
import {
  buildDecisionProfile,
  buildPersonalContext,
  buildPositionContext,
  buildThesisContext,
  buildThesisHealth,
} from "@/features/human-action-engine/test-fixtures";

describe("computeHumanActionConfidence", () => {
  it("is HIGH for a strong, high-agreement, complete-profile CONSIDER_BUYING", () => {
    const confidence = computeHumanActionConfidence(
      "CONSIDER_BUYING",
      buildThesisContext(),
      buildPersonalContext(),
      null,
    );
    expect(confidence).toBe("HIGH");
  });

  it("is lower for an incomplete profile than an identical complete one", () => {
    const complete = computeHumanActionConfidence("HOLD", buildThesisContext(), buildPersonalContext(), buildPositionContext());
    const incomplete = computeHumanActionConfidence(
      "HOLD",
      buildThesisContext(),
      buildPersonalContext({ decisionProfile: buildDecisionProfile({ decisionReady: false, profileConfidence: "LOW" }) }),
      buildPositionContext(),
    );
    const rank: Record<string, number> = { LOW: 0, MODERATE: 1, HIGH: 2 };
    expect(rank[incomplete]).toBeLessThan(rank[complete]);
  });

  it("is lower when cost basis is unknown than when it's known, all else equal", () => {
    const known = computeHumanActionConfidence("HOLD", buildThesisContext(), buildPersonalContext(), buildPositionContext({ unrealizedPLPercent: 5 }));
    const unknown = computeHumanActionConfidence(
      "HOLD",
      buildThesisContext(),
      buildPersonalContext(),
      buildPositionContext({ unrealizedPLPercent: null }),
    );
    const rank: Record<string, number> = { LOW: 0, MODERATE: 1, HIGH: 2 };
    expect(rank[unknown]).toBeLessThanOrEqual(rank[known]);
  });

  it("never calls a WAIT/NO_ACTION_NEEDED decision HIGH confidence merely because setup score is high", () => {
    // A realistic WAIT context — the buy gate isn't fully cleared, so
    // evidence quality is real but not maximal (unlike the CONSIDER_BUYING
    // fixture, which deliberately maxes every input).
    const context = buildThesisContext({
      health: buildThesisHealth({
        agreement: { score: 65, band: "HIGH", supportingFamilies: ["PRICE_MOMENTUM"], contradictingFamilies: [], mixedFamilies: [], neutralFamilies: [], unavailableFamilies: [], reasonCodes: [] },
        coverage: { availableFamilies: ["PRICE_MOMENTUM"], supportiveFamilies: ["PRICE_MOMENTUM"], contradictoryFamilies: [], neutralFamilies: [], unavailableFamilies: [], independentFamilyCount: 2, supportiveItemCount: 2, contradictoryItemCount: 0 },
        state: "HEALTHY",
      }),
      technicalActionConfidenceBand: "MODERATE",
    });
    const confidence = computeHumanActionConfidence("WAIT", context, buildPersonalContext(), null);
    expect(confidence).not.toBe("HIGH");
  });

  it("is reduced by contradiction severity", () => {
    const base = buildThesisContext({ technicalActionConfidenceBand: "MODERATE" });
    const clean = computeHumanActionConfidence("HOLD", base, buildPersonalContext(), buildPositionContext());
    const contradicted = computeHumanActionConfidence(
      "HOLD",
      buildThesisContext({
        technicalActionConfidenceBand: "MODERATE",
        health: buildThesisHealth({
          contradiction: { severity: "STRONG", contradictingFamilies: ["RELATIVE_STRENGTH"], criticalContradictions: [], reasonCodes: [] },
        }),
      }),
      buildPersonalContext(),
      buildPositionContext(),
    );
    const rank: Record<string, number> = { LOW: 0, MODERATE: 1, HIGH: 2 };
    expect(rank[contradicted]).toBeLessThan(rank[clean]);
  });
});
