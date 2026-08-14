import { describe, expect, it } from "vitest";
import { computeContradictionSeverity } from "@/features/evidence-engine/contradiction-severity";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";

describe("computeContradictionSeverity", () => {
  it("returns NONE when no family is contradictory", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const result = computeContradictionSeverity(states, "SWING");
    expect(result.severity).toBe("NONE");
    expect(result.criticalContradictions).toHaveLength(0);
  });

  it("returns MINOR for a very weak, non-critical contradiction", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({
        family: "MACRO",
        direction: "CONTRADICTORY",
        strength: { score: 25, band: "WEAK" },
        reliability: "LOW",
        freshness: "STALE",
      }),
    ]);
    const result = computeContradictionSeverity(states, "SWING"); // MACRO not critical for SWING
    expect(result.severity).toBe("MINOR");
  });

  it("returns MODERATE for a moderate-strength contradiction in a non-critical family", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "FUNDAMENTAL", direction: "CONTRADICTORY", strength: { score: 35, band: "MODERATE" } }),
    ]);
    const result = computeContradictionSeverity(states, "SWING"); // FUNDAMENTAL not critical for SWING
    expect(result.severity).toBe("MODERATE");
  });

  it("returns STRONG or CRITICAL for a strong contradiction in a horizon-critical family", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 85, band: "VERY_STRONG" } }),
    ]);
    const result = computeContradictionSeverity(states, "SWING"); // PRICE_MOMENTUM IS critical for SWING
    expect(["STRONG", "CRITICAL"]).toContain(result.severity);
  });

  it("returns CRITICAL when multiple independent critical families contradict the thesis", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 85, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const result = computeContradictionSeverity(states, "SWING");
    expect(result.severity).toBe("CRITICAL");
    expect(result.criticalContradictions.length).toBeGreaterThan(0);
  });

  it("never marks a stale, low-reliability contradiction as CRITICAL, even in a critical family", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({
        family: "PRICE_MOMENTUM",
        direction: "CONTRADICTORY",
        strength: { score: 90, band: "VERY_STRONG" },
        reliability: "LOW",
        freshness: "STALE",
      }),
    ]);
    const result = computeContradictionSeverity(states, "SWING");
    expect(result.severity).not.toBe("CRITICAL");
    expect(result.criticalContradictions).toHaveLength(0);
  });

  it("only includes horizon-critical families in criticalContradictions, never a non-critical one", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "FUNDAMENTAL", direction: "CONTRADICTORY", strength: { score: 95, band: "VERY_STRONG" } }),
    ]);
    const result = computeContradictionSeverity(states, "SWING"); // FUNDAMENTAL is not critical for SWING
    expect(result.criticalContradictions).not.toContain("FUNDAMENTAL");
  });

  it("excludes PORTFOLIO_PERSONAL from contradiction severity entirely (objective/personal separation)", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PORTFOLIO_PERSONAL", direction: "CONTRADICTORY", strength: { score: 95, band: "VERY_STRONG" } }),
    ]);
    const result = computeContradictionSeverity(states, "SWING");
    expect(result.severity).toBe("NONE");
  });
});
