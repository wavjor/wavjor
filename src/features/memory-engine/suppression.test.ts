import { describe, expect, it } from "vitest";
import {
  computeSuppressionMetadata,
  MAX_SUPPRESSION_LEVEL,
} from "@/features/memory-engine/suppression";

describe("computeSuppressionMetadata", () => {
  it("no recurrence history (trend: null) means full prominence", () => {
    expect(computeSuppressionMetadata(null, 0)).toEqual({
      level: 0,
      visible: true,
      reason: "no recurrence history",
    });
  });

  it("a brand-new trend means full prominence", () => {
    expect(computeSuppressionMetadata("new", 1)).toMatchObject({ level: 0, visible: true });
  });

  it("a materially changed trend (worsening/improving) always resets to full prominence, regardless of occurrenceCount", () => {
    expect(computeSuppressionMetadata("worsening", 10)).toMatchObject({ level: 0, visible: true });
    expect(computeSuppressionMetadata("improving", 10)).toMatchObject({ level: 0, visible: true });
  });

  it("a single unchanged occurrence is not yet faded", () => {
    expect(computeSuppressionMetadata("recurring", 1)).toMatchObject({ level: 0 });
  });

  it("repeated unchanged occurrences gradually increase suppression level", () => {
    const two = computeSuppressionMetadata("recurring", 2).level;
    const three = computeSuppressionMetadata("recurring", 3).level;
    const four = computeSuppressionMetadata("unchanged", 4).level;
    expect(two).toBeGreaterThan(0);
    expect(three).toBeGreaterThan(two);
    expect(four).toBeGreaterThan(three);
  });

  it("suppression level never reaches or exceeds MAX_SUPPRESSION_LEVEL, no matter how many occurrences", () => {
    const result = computeSuppressionMetadata("recurring", 1000);
    expect(result.level).toBeLessThan(1);
    expect(result.level).toBeLessThanOrEqual(MAX_SUPPRESSION_LEVEL);
  });

  it("visible is always true — a finding can never be marked fully hidden", () => {
    for (const trend of [
      "new",
      "recurring",
      "worsening",
      "improving",
      "unchanged",
      null,
    ] as const) {
      expect(computeSuppressionMetadata(trend, 50).visible).toBe(true);
    }
  });
});
