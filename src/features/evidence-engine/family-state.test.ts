import { describe, expect, it } from "vitest";
import { computeFamilyStates, effectiveStrength } from "@/features/evidence-engine/family-state";
import { buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";

describe("computeFamilyStates", () => {
  it("returns all 11 families, UNAVAILABLE when no items exist for a family", () => {
    const states = computeFamilyStates([]);
    expect(states).toHaveLength(11);
    expect(states.every((state) => state.dominantDirection === "UNAVAILABLE")).toBe(true);
  });

  it("dominance is SUPPORTIVE when supportive strength materially outweighs contradictory", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const momentum = states.find((state) => state.family === "PRICE_MOMENTUM")!;
    expect(momentum.dominantDirection).toBe("SUPPORTIVE");
  });

  it("dominance is CONTRADICTORY when contradictory strength materially outweighs supportive", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 80, band: "VERY_STRONG" } }),
    ]);
    const volume = states.find((state) => state.family === "VOLUME_LIQUIDITY")!;
    expect(volume.dominantDirection).toBe("CONTRADICTORY");
  });

  it("dominance is MIXED when neither side clearly dominates", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "SECTOR_PEER", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" } }),
      buildEvidenceItem({ family: "SECTOR_PEER", direction: "CONTRADICTORY", strength: { score: 50, band: "MODERATE" } }),
    ]);
    const sector = states.find((state) => state.family === "SECTOR_PEER")!;
    expect(sector.dominantDirection).toBe("MIXED");
  });

  it("dominance is NEUTRAL when only neutral evidence exists", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "MACRO", direction: "NEUTRAL", strength: { score: 40, band: "MODERATE" } }),
    ]);
    const macro = states.find((state) => state.family === "MACRO")!;
    expect(macro.dominantDirection).toBe("NEUTRAL");
  });

  it("dominance is UNAVAILABLE, never MIXED/CONTRADICTORY, when a family has no usable evidence", () => {
    const states = computeFamilyStates([]);
    const fundamental = states.find((state) => state.family === "FUNDAMENTAL")!;
    expect(fundamental.dominantDirection).toBe("UNAVAILABLE");
  });

  it("does not let multiple correlated supportive items inflate supportiveStrength beyond the strongest single item (max, never sum)", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 60, band: "STRONG" } }),
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 55, band: "MODERATE" } }),
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 65, band: "STRONG" } }),
    ]);
    const momentum = states.find((state) => state.family === "PRICE_MOMENTUM")!;
    expect(momentum.supportiveStrength).toBe(65); // strongest item's effective strength, not 60+55+65
  });

  it("stale evidence loses weight relative to fresh evidence of the same raw strength", () => {
    const fresh = effectiveStrength(
      buildEvidenceItem({ strength: { score: 80, band: "VERY_STRONG" }, freshness: "FRESH" }),
    );
    const stale = effectiveStrength(
      buildEvidenceItem({ strength: { score: 80, band: "VERY_STRONG" }, freshness: "STALE" }),
    );
    expect(stale).toBeLessThan(fresh);
  });

  it("expired evidence contributes zero effective strength — stops supporting, never becomes contradictory", () => {
    const states = computeFamilyStates([
      buildEvidenceItem({ family: "VOLATILITY", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" }, freshness: "EXPIRED" }),
    ]);
    const volatility = states.find((state) => state.family === "VOLATILITY")!;
    expect(volatility.supportiveStrength).toBe(0);
    expect(volatility.dominantDirection).toBe("UNAVAILABLE");
    expect(volatility.activeEvidenceCount).toBe(0);
  });

  it("reliability weighting lowers effective strength for LOW vs HIGH reliability", () => {
    const high = effectiveStrength(buildEvidenceItem({ strength: { score: 80, band: "VERY_STRONG" }, reliability: "HIGH" }));
    const low = effectiveStrength(buildEvidenceItem({ strength: { score: 80, band: "VERY_STRONG" }, reliability: "LOW" }));
    expect(low).toBeLessThan(high);
  });

  it("strength weighting: a VERY_WEAK item contributes less than a VERY_STRONG item, all else equal", () => {
    const weak = effectiveStrength(buildEvidenceItem({ strength: { score: 10, band: "VERY_WEAK" } }));
    const strong = effectiveStrength(buildEvidenceItem({ strength: { score: 90, band: "VERY_STRONG" } }));
    expect(weak).toBeLessThan(strong);
  });

  it("family confidence is 0 for an UNAVAILABLE family", () => {
    const states = computeFamilyStates([]);
    expect(states.every((state) => state.confidence === 0)).toBe(true);
  });

  it("family confidence is higher for HIGH reliability + FRESH than LOW reliability + STALE", () => {
    const goodStates = computeFamilyStates([
      buildEvidenceItem({ family: "NEWS_CATALYST", reliability: "HIGH", freshness: "FRESH" }),
    ]);
    const poorStates = computeFamilyStates([
      buildEvidenceItem({ family: "NEWS_CATALYST", reliability: "LOW", freshness: "STALE" }),
    ]);
    const good = goodStates.find((state) => state.family === "NEWS_CATALYST")!;
    const poor = poorStates.find((state) => state.family === "NEWS_CATALYST")!;
    expect(good.confidence).toBeGreaterThan(poor.confidence);
  });

  it("tracks strongestSupportiveEvidence / strongestContradictoryEvidence by id", () => {
    const strongItem = buildEvidenceItem({
      family: "RELATIVE_STRENGTH",
      direction: "SUPPORTIVE",
      strength: { score: 90, band: "VERY_STRONG" },
      id: "evidence:strong",
    });
    const weakItem = buildEvidenceItem({
      family: "RELATIVE_STRENGTH",
      direction: "SUPPORTIVE",
      strength: { score: 30, band: "WEAK" },
      id: "evidence:weak",
    });
    const states = computeFamilyStates([weakItem, strongItem]);
    const rs = states.find((state) => state.family === "RELATIVE_STRENGTH")!;
    expect(rs.strongestSupportiveEvidence?.id).toBe("evidence:strong");
  });
});
