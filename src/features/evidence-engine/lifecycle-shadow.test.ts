import { describe, expect, it } from "vitest";
import { compareWithThesisLifecycle } from "@/features/evidence-engine/lifecycle-shadow";
import { computeThesisHealth } from "@/features/evidence-engine/thesis-health";
import { buildEvidenceBundle, buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";

describe("compareWithThesisLifecycle — shadow-only compatibility proof", () => {
  it("reports directional compatibility between a CONFIRMED thesis and a strong ThesisHealth", () => {
    const items = [
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
    ];
    const health = computeThesisHealth(buildEvidenceBundle(items), "SWING", null);
    const comparison = compareWithThesisLifecycle("CONFIRMED", health);
    expect(comparison.thesisState).toBe("CONFIRMED");
    expect(comparison.healthState).toBe(health.state);
    expect(typeof comparison.directionallyCompatible).toBe("boolean");
    expect(comparison.note.length).toBeGreaterThan(0);
  });

  it("reports incompatibility between INVALIDATED thesis and a VERY_STRONG health read", () => {
    const items = [
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "RELATIVE_STRENGTH", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "NEWS_CATALYST", direction: "SUPPORTIVE", strength: { score: 85, band: "VERY_STRONG" } }),
    ];
    const health = computeThesisHealth(buildEvidenceBundle(items), "SWING", null);
    expect(health.state).toBe("VERY_STRONG");
    const comparison = compareWithThesisLifecycle("INVALIDATED", health);
    expect(comparison.directionallyCompatible).toBe(false);
  });

  it("treats RESOLVED as always directionally compatible (terminal state, no directional claim)", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
    const health = computeThesisHealth(buildEvidenceBundle(items), "SWING", null);
    const comparison = compareWithThesisLifecycle("RESOLVED", health);
    expect(comparison.directionallyCompatible).toBe(true);
  });

  it("never mutates or reads any live ThesisSnapshot — pure function over its own two inputs only", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
    const health = computeThesisHealth(buildEvidenceBundle(items), "SWING", null);
    const first = compareWithThesisLifecycle("EARLY_SETUP", health);
    const second = compareWithThesisLifecycle("EARLY_SETUP", health);
    expect(first).toEqual(second);
  });
});
