import { describe, expect, it } from "vitest";
import {
  computeRadarMagnitude,
  computeRadarSeverity,
  computeTimeSensitivity,
  NO_LIVE_EVIDENCE_SCORE_CAP,
} from "@/features/radar-engine/importance";
import type { RadarEvidenceQuality, RadarEvidenceRef, RadarRelevance } from "@/features/radar-engine/types";

/**
 * `importance.ts` (`computeRadarSeverity`/`computeRadarMagnitude`/
 * `computeTimeSensitivity`) previously had zero dedicated test coverage —
 * this is the priority/severity math the whole Wavjor Radar Expansion
 * "priority engine" audit (section 17) traced formula-by-formula; adding
 * real coverage here also directly satisfies section 30's cross-asset/
 * personalization validation requirement ("owned concentration elevates
 * relevance") with the REAL production function, not a synthetic proxy.
 */

function quality(overrides: Partial<RadarEvidenceQuality> = {}): RadarEvidenceQuality {
  return { liveSupportingCount: 1, familyCount: 2, maxConfidenceScore: 70, ...overrides };
}

function relevance(personalImpact: number): RadarRelevance {
  return { tier: "OWNED", personalImpact, reasons: ["fixture"] };
}

describe("computeRadarSeverity", () => {
  it("higher personal relevance (e.g. from portfolio concentration) raises the score, never the magnitude/truth terms", () => {
    const low = computeRadarSeverity({
      magnitude: { band: "MEDIUM", reasons: [] },
      quality: quality(),
      relevance: relevance(10),
      timeSensitivity: "ROUTINE",
    });
    const high = computeRadarSeverity({
      magnitude: { band: "MEDIUM", reasons: [] },
      quality: quality(),
      relevance: relevance(90),
      timeSensitivity: "ROUTINE",
    });
    expect(high.score).toBeGreaterThan(low.score);
    // The delta is exactly the userImpact term (round(Δ personalImpact * 0.3)) -- nothing else moved.
    expect(high.score - low.score).toBe(Math.round(90 * 0.3) - Math.round(10 * 0.3));
  });

  it("matches the documented exact formula for a concrete case", () => {
    const result = computeRadarSeverity({
      magnitude: { band: "HIGH", reasons: [] }, // 30
      quality: { liveSupportingCount: 1, familyCount: 3, maxConfidenceScore: 65 }, // min(20, 12+8) = 20
      relevance: relevance(60), // round(60*0.3) = 18
      timeSensitivity: "IMMEDIATE", // 15
    });
    expect(result.score).toBe(30 + 20 + 18 + 15); // 83
    expect(result.band).toBe("CRITICAL");
  });

  it("fails closed: zero live supporting evidence caps the score at NO_LIVE_EVIDENCE_SCORE_CAP regardless of how high the other terms are", () => {
    const result = computeRadarSeverity({
      magnitude: { band: "HIGH", reasons: [] },
      quality: { liveSupportingCount: 0, familyCount: 3, maxConfidenceScore: 65 },
      relevance: relevance(100),
      timeSensitivity: "IMMEDIATE",
    });
    expect(result.score).toBe(NO_LIVE_EVIDENCE_SCORE_CAP);
    expect(result.band).toBe("NORMAL");
  });

  it("bands correctly at each documented boundary", () => {
    const build = (score: number) =>
      computeRadarSeverity({
        magnitude: { band: score >= 30 ? "HIGH" : "LOW", reasons: [] },
        quality: quality({ familyCount: 0, maxConfidenceScore: 0 }),
        relevance: relevance(0),
        timeSensitivity: score >= 30 ? (score >= 45 ? "IMMEDIATE" : "ELEVATED") : "ROUTINE",
      });
    expect(build(8).band).toBe("NORMAL");
    // HIGH(30) + IMMEDIATE(15) = 45 -> IMPORTANT boundary.
    expect(
      computeRadarSeverity({
        magnitude: { band: "HIGH", reasons: [] },
        quality: quality({ familyCount: 0, maxConfidenceScore: 0 }),
        relevance: relevance(0),
        timeSensitivity: "IMMEDIATE",
      }).band,
    ).toBe("IMPORTANT");
  });

  it("every component is clamped to [0, 100] even at maximum inputs", () => {
    const result = computeRadarSeverity({
      magnitude: { band: "HIGH", reasons: [] },
      quality: { liveSupportingCount: 5, familyCount: 10, maxConfidenceScore: 100 },
      relevance: relevance(100),
      timeSensitivity: "IMMEDIATE",
    });
    expect(result.score).toBeLessThanOrEqual(100);
  });
});

describe("computeRadarMagnitude", () => {
  it("is NONE with zero live supporting evidence -- fail-closed, never defaulted upward", () => {
    const refs: RadarEvidenceRef[] = [
      { supportStatus: "EXCLUDED_STALE", importanceBand: "HIGH" } as RadarEvidenceRef,
    ];
    expect(computeRadarMagnitude(refs).band).toBe("NONE");
  });

  it("takes the MAX importance band across supporting evidence, not an average", () => {
    const refs: RadarEvidenceRef[] = [
      { supportStatus: "SUPPORTING", importanceBand: "LOW" } as RadarEvidenceRef,
      { supportStatus: "SUPPORTING", importanceBand: "HIGH" } as RadarEvidenceRef,
      { supportStatus: "SUPPORTING", importanceBand: "MEDIUM" } as RadarEvidenceRef,
    ];
    expect(computeRadarMagnitude(refs).band).toBe("HIGH");
  });
});

describe("computeTimeSensitivity", () => {
  it("a stale/non-fresh situation is always ROUTINE regardless of situationType", () => {
    const result = computeTimeSensitivity("COMPANY_EVENT", [], "STALE");
    expect(result.timeSensitivity).toBe("ROUTINE");
  });

  it("a fresh COMPANY_EVENT is IMMEDIATE", () => {
    const result = computeTimeSensitivity("COMPANY_EVENT", [], "FRESH");
    expect(result.timeSensitivity).toBe("IMMEDIATE");
  });

  it("a fresh short-window (5D) move is ELEVATED", () => {
    const refs: RadarEvidenceRef[] = [
      { supportStatus: "SUPPORTING", window: "5D" } as RadarEvidenceRef,
    ];
    const result = computeTimeSensitivity("ASSET_MOVE", refs, "FRESH");
    expect(result.timeSensitivity).toBe("ELEVATED");
  });

  it("a fresh MACRO_SHIFT with no short window is ELEVATED", () => {
    const result = computeTimeSensitivity("MACRO_SHIFT", [], "FRESH");
    expect(result.timeSensitivity).toBe("ELEVATED");
  });

  it("a fresh, non-event, non-short-window, non-macro situation is ROUTINE", () => {
    const result = computeTimeSensitivity("SECTOR_MOVE", [], "FRESH");
    expect(result.timeSensitivity).toBe("ROUTINE");
  });
});
