import { describe, expect, it } from "vitest";
import {
  computePriority,
  priorityBandFromScore,
  strengthToScore,
} from "@/features/intelligence-engine/scoring";

describe("strengthToScore", () => {
  it("maps every strength tier to a distinct increasing score", () => {
    expect(strengthToScore("WEAK")).toBeLessThan(strengthToScore("MODERATE"));
    expect(strengthToScore("MODERATE")).toBeLessThan(strengthToScore("STRONG"));
    expect(strengthToScore("STRONG")).toBeLessThan(strengthToScore("VERY_STRONG"));
  });
});

describe("priorityBandFromScore", () => {
  it("bands scores per section 10's exact boundaries", () => {
    expect(priorityBandFromScore(100)).toBe("HIGH");
    expect(priorityBandFromScore(80)).toBe("HIGH");
    expect(priorityBandFromScore(79)).toBe("MEDIUM");
    expect(priorityBandFromScore(60)).toBe("MEDIUM");
    expect(priorityBandFromScore(59)).toBe("LOW");
    expect(priorityBandFromScore(40)).toBe("LOW");
    expect(priorityBandFromScore(39)).toBe("SUPPRESS");
    expect(priorityBandFromScore(0)).toBe("SUPPRESS");
  });
});

describe("computePriority", () => {
  it("applies section 10's exact weighted formula", () => {
    const priority = computePriority({
      personalImpact: 80,
      strength: "STRONG", // -> 75
      confidence: 90,
      novelty: 50,
    });
    // 80*0.35 + 75*0.25 + 90*0.20 + 50*0.20 = 28 + 18.75 + 18 + 10 = 74.75 -> 75
    expect(priority).toBe(75);
  });

  it("a maximal input reaches the HIGH band", () => {
    const priority = computePriority({
      personalImpact: 100,
      strength: "VERY_STRONG",
      confidence: 100,
      novelty: 100,
    });
    expect(priority).toBeGreaterThanOrEqual(80);
    expect(priorityBandFromScore(priority)).toBe("HIGH");
  });

  it("a minimal input reaches the SUPPRESS band", () => {
    const priority = computePriority({
      personalImpact: 0,
      strength: "WEAK",
      confidence: 0,
      novelty: 0,
    });
    expect(priorityBandFromScore(priority)).toBe("SUPPRESS");
  });

  it("never exceeds 100 even with out-of-range-but-summed-high inputs", () => {
    const priority = computePriority({
      personalImpact: 100,
      strength: "VERY_STRONG",
      confidence: 100,
      novelty: 100,
    });
    expect(priority).toBeLessThanOrEqual(100);
  });
});
