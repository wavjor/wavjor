import { describe, expect, it } from "vitest";
import { buildHealthPresentation } from "@/features/evidence-engine/health-presentation";
import { computeThesisHealth } from "@/features/evidence-engine/thesis-health";
import { computeFamilyStates } from "@/features/evidence-engine/family-state";
import { buildEvidenceBundle, buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";

describe("buildHealthPresentation", () => {
  it("produces a headline combining state and trend suffix", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } })];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    const presentation = buildHealthPresentation(health, computeFamilyStates(items));
    expect(presentation.headline).not.toContain("_");
    expect(presentation.headline.length).toBeGreaterThan(0);
  });

  it("never surfaces a raw numeric score in the headline", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    const presentation = buildHealthPresentation(health, computeFamilyStates(items));
    expect(/\d/.test(presentation.headline)).toBe(false);
  });

  it("lists supportive families under `supporting`", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", strength: { score: 90, band: "VERY_STRONG" } })];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    const presentation = buildHealthPresentation(health, computeFamilyStates(items));
    expect(presentation.supporting.some((line) => line.family === "PRICE_MOMENTUM")).toBe(true);
  });

  it("lists critical contradictions with a distinct explanatory line", () => {
    const items = [
      buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "CONTRADICTORY", strength: { score: 90, band: "VERY_STRONG" } }),
      buildEvidenceItem({ family: "VOLUME_LIQUIDITY", direction: "CONTRADICTORY", strength: { score: 85, band: "VERY_STRONG" } }),
    ];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    const presentation = buildHealthPresentation(health, computeFamilyStates(items));
    expect(presentation.criticalContradictions.length).toBeGreaterThan(0);
    expect(presentation.invalidationRisk).toBe("High");
  });

  it("reports Low invalidation risk when there is no contradiction", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    const presentation = buildHealthPresentation(health, computeFamilyStates(items));
    expect(presentation.invalidationRisk).toBe("Low");
  });

  it("lists UNAVAILABLE families under `missing`, phrased as an honest gap", () => {
    const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
    const bundle = buildEvidenceBundle(items);
    const health = computeThesisHealth(bundle, "SWING", null);
    const presentation = buildHealthPresentation(health, computeFamilyStates(items));
    expect(presentation.missing.some((line) => line.family === "FUNDAMENTAL")).toBe(true);
    expect(presentation.missing.every((line) => line.text.startsWith("No "))).toBe(true);
  });
});
