import { describe, expect, it } from "vitest";
import { strengthFromScore } from "@/features/evidence-engine/strength";

describe("strengthFromScore", () => {
  it("clamps below 0 to 0 and bands it VERY_WEAK", () => {
    expect(strengthFromScore(-20)).toEqual({ score: 0, band: "VERY_WEAK" });
  });

  it("clamps above 100 to 100 and bands it VERY_STRONG", () => {
    expect(strengthFromScore(150)).toEqual({ score: 100, band: "VERY_STRONG" });
  });

  it.each([
    [0, "VERY_WEAK"],
    [19, "VERY_WEAK"],
    [20, "WEAK"],
    [39, "WEAK"],
    [40, "MODERATE"],
    [59, "MODERATE"],
    [60, "STRONG"],
    [79, "STRONG"],
    [80, "VERY_STRONG"],
    [100, "VERY_STRONG"],
  ])("bands score %i as %s", (score, band) => {
    expect(strengthFromScore(score).band).toBe(band);
  });

  it("rounds fractional scores", () => {
    expect(strengthFromScore(59.6).score).toBe(60);
  });
});
