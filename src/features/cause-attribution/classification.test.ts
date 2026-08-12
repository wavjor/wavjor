import { describe, expect, it } from "vitest";
import { classifyCause } from "@/features/cause-attribution/classification";
import type { CauseDriver } from "@/features/cause-attribution/types";

function driver(overrides: Partial<CauseDriver> = {}): CauseDriver {
  return {
    driverType: "EARNINGS",
    isCatalystLike: true,
    evidenceRefId: "fev:test:1",
    family: "event",
    direction: "NEGATIVE",
    effectiveAt: "2026-08-01T00:00:00.000Z",
    observedAt: "2026-08-09T12:00:00.000Z",
    provenance: "LIVE",
    isSimulated: false,
    supportScore: 90,
    timing: "EVENT_BEFORE_MOVE",
    temporalFit: "STRONG",
    reasonCode: "temporal:precedes-move-window",
    headline: "Test headline",
    sourceName: "Reuters",
    sourceUrl: "https://example.com/a",
    rawMetricValue: null,
    benchmarkSymbol: null,
    ...overrides,
  };
}

describe("classifyCause", () => {
  it("test #1 — CONFIRMED_CATALYST: strong timing + aligned direction + zero contradictions + non-LOW coverage", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ temporalFit: "STRONG" }),
      liveDriverCount: 3,
      directionFit: "ALIGNED",
      evidenceCoverage: "HIGH",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("CONFIRMED_CATALYST");
  });

  it("test #2 — LIKELY_DRIVER: good but not definitive (MODERATE) timing, aligned direction", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ temporalFit: "MODERATE" }),
      liveDriverCount: 2,
      directionFit: "ALIGNED",
      evidenceCoverage: "MODERATE",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("LIKELY_DRIVER");
  });

  it("STRONG timing but a contradiction present downgrades from CONFIRMED_CATALYST to LIKELY_DRIVER, not silently ignored", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ temporalFit: "STRONG" }),
      liveDriverCount: 3,
      directionFit: "ALIGNED",
      evidenceCoverage: "HIGH",
      contradictionCount: 1,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("LIKELY_DRIVER");
  });

  it("LOW coverage blocks CONFIRMED_CATALYST even with perfect timing/direction, still allows LIKELY_DRIVER", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ temporalFit: "STRONG" }),
      liveDriverCount: 1,
      directionFit: "ALIGNED",
      evidenceCoverage: "LOW",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("LIKELY_DRIVER");
  });

  it("test #3 — CONTRIBUTING_FACTORS: no catalyst-like candidate, but >=2 live drivers exist and don't contradict (Phase 3N — no event)", () => {
    const result = classifyCause({
      candidatePrimaryDriver: null,
      liveDriverCount: 3,
      directionFit: "ALIGNED",
      evidenceCoverage: "HIGH",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("CONTRIBUTING_FACTORS");
  });

  it("test #13/#14/#15 — a single supporting-only driver (sector-only/momentum-only/volume-only) never reaches CONTRIBUTING_FACTORS on its own (needs >=2)", () => {
    const result = classifyCause({
      candidatePrimaryDriver: null,
      liveDriverCount: 1,
      directionFit: "ALIGNED",
      evidenceCoverage: "LOW",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("CAUSE_UNKNOWN");
  });

  it("test #4 — CAUSE_UNKNOWN: no live evidence at all, regardless of any other input", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ temporalFit: "STRONG" }),
      liveDriverCount: 5,
      directionFit: "ALIGNED",
      evidenceCoverage: "HIGH",
      contradictionCount: 0,
      hasAnyLiveEvidence: false,
    });
    expect(result.classification).toBe("CAUSE_UNKNOWN");
  });

  it("test #7 — a CONTRADICTORY direction fit blocks CONTRIBUTING_FACTORS too, forcing CAUSE_UNKNOWN even with multiple drivers", () => {
    const result = classifyCause({
      candidatePrimaryDriver: null,
      liveDriverCount: 3,
      directionFit: "CONTRADICTORY",
      evidenceCoverage: "HIGH",
      contradictionCount: 2,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("CAUSE_UNKNOWN");
  });

  it("a candidate driver that isn't catalyst-like (e.g. momentum) can never reach CONFIRMED_CATALYST/LIKELY_DRIVER — Phase 3F structural gate", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({
        driverType: "MOMENTUM",
        isCatalystLike: false,
        temporalFit: "STRONG",
      }),
      liveDriverCount: 2,
      directionFit: "ALIGNED",
      evidenceCoverage: "HIGH",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    // classifyCause is defensive: even if a caller mistakenly passed a
    // non-catalyst-like candidate, candidateQualifies() rejects it and the
    // result falls through to CONTRIBUTING_FACTORS (2 live drivers, no
    // contradiction) rather than ever naming it a catalyst.
    expect(result.classification).toBe("CONTRIBUTING_FACTORS");
  });

  it("a simulated candidate driver can never independently create CONFIRMED_CATALYST or LIKELY_DRIVER (test #9/#31)", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ isSimulated: true, temporalFit: "STRONG" }),
      liveDriverCount: 0,
      directionFit: "ALIGNED",
      evidenceCoverage: "LOW",
      contradictionCount: 0,
      hasAnyLiveEvidence: false,
    });
    expect(result.classification).toBe("CAUSE_UNKNOWN");
  });

  it("a candidate driver with non-evidentiary provenance can never qualify, regardless of timing/direction", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ provenance: "FALLBACK", temporalFit: "STRONG" }),
      liveDriverCount: 2,
      directionFit: "ALIGNED",
      evidenceCoverage: "HIGH",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.classification).toBe("CONTRIBUTING_FACTORS");
  });

  it("preserves an explanatory reason-code trail for every gate evaluated, not just the final one", () => {
    const result = classifyCause({
      candidatePrimaryDriver: driver({ temporalFit: "WEAK" }),
      liveDriverCount: 2,
      directionFit: "ALIGNED",
      evidenceCoverage: "MODERATE",
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    });
    expect(result.reasonCodes).toContain("gate:confirmed-catalyst-not-cleared");
    expect(result.reasonCodes).toContain("gate:likely-driver-not-cleared");
    expect(result.reasonCodes).toContain("gate:contributing-factors-cleared");
  });

  it("is deterministic — repeated evaluation with identical input always produces the same classification (test #20)", () => {
    const input = {
      candidatePrimaryDriver: driver({ temporalFit: "STRONG" }),
      liveDriverCount: 3,
      directionFit: "ALIGNED" as const,
      evidenceCoverage: "HIGH" as const,
      contradictionCount: 0,
      hasAnyLiveEvidence: true,
    };
    expect(classifyCause(input)).toEqual(classifyCause(input));
  });
});
