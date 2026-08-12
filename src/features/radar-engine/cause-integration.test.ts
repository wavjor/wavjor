import { describe, expect, it } from "vitest";
import { assessRadar } from "@/features/radar-engine/assessment";
import { buildRadarInput, RADAR_FIXTURE_EVALUATED_AT } from "@/features/radar-engine/test-fixtures";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";

/**
 * Market Intelligence V2 Phase 3L — Radar Engine integration (test #26).
 * Confirms Radar Engine ATTACHES an already-computed cause result to the
 * matching radar situation (keyed by its own anchor's Fusion id), never
 * recomputes cause logic, and existing lifecycle/severity/routing behavior
 * is unaffected.
 */

function buildCauseResult(overrides: Partial<CauseAttributionResult> = {}): CauseAttributionResult {
  return {
    situationId: "fus:asset_move:asset:AAPL:movement:5D",
    subjectSymbol: "AAPL",
    classification: "LIKELY_DRIVER",
    primaryDriver: {
      driverType: "LEGAL",
      isCatalystLike: true,
      evidenceRefId: "fev:aapl:lawsuit:1",
      family: "event",
      direction: "NEGATIVE",
      effectiveAt: "2026-08-01T00:00:00.000Z",
      observedAt: RADAR_FIXTURE_EVALUATED_AT,
      provenance: "LIVE",
      isSimulated: false,
      supportScore: 90,
      timing: "EVENT_BEFORE_MOVE",
      temporalFit: "STRONG",
      reasonCode: "temporal:precedes-move-window",
      headline: "Apple faces class action lawsuit",
      sourceName: "Reuters",
      sourceUrl: "https://example.com/a",
      rawMetricValue: null,
      benchmarkSymbol: null,
    },
    supportingDrivers: [],
    contradictingEvidence: [],
    confidenceScore: 81,
    temporalFit: "STRONG",
    directionFit: "ALIGNED",
    evidenceCoverage: "MODERATE",
    reasonCodes: ["gate:likely-driver-cleared"],
    observedAt: RADAR_FIXTURE_EVALUATED_AT,
    isSimulated: false,
    provenance: "LIVE",
    ...overrides,
  };
}

describe("Radar Engine — Cause Attribution integration (Phase 3L)", () => {
  it("attaches the matching cause result to the situation built from that anchor", () => {
    const input = buildRadarInput({ causeAttributions: [buildCauseResult()] });
    const [situation] = assessRadar(input);

    expect(situation.primarySymbol).toBe("AAPL");
    expect(situation.cause).not.toBeNull();
    expect(situation.cause?.classification).toBe("LIKELY_DRIVER");
    expect(situation.cause?.primaryDriver?.driverType).toBe("LEGAL");
  });

  it("cause is null when no matching cause result exists", () => {
    const input = buildRadarInput({ causeAttributions: [] });
    const [situation] = assessRadar(input);
    expect(situation.cause).toBeNull();
  });

  it("cause is null when causeAttributions is omitted — backward compatible", () => {
    const input = buildRadarInput();
    delete (input as { causeAttributions?: unknown }).causeAttributions;
    const [situation] = assessRadar(input);
    expect(situation.cause).toBeNull();
  });

  it("a cause result for a different situation id never leaks onto an unrelated radar situation", () => {
    const input = buildRadarInput({
      causeAttributions: [
        buildCauseResult({ situationId: "fus:asset_move:asset:MSFT:movement:5D" }),
      ],
    });
    const [situation] = assessRadar(input);
    expect(situation.cause).toBeNull();
  });

  it("does not change severity/lifecycle-relevant truth fields — cause is purely additive (regression)", () => {
    const withoutCause = assessRadar(buildRadarInput({ causeAttributions: [] }))[0];
    const withCause = assessRadar(buildRadarInput({ causeAttributions: [buildCauseResult()] }))[0];

    expect(withCause.severity).toEqual(withoutCause.severity);
    expect(withCause.direction).toBe(withoutCause.direction);
    expect(withCause.routing).toEqual(withoutCause.routing);
    expect(withCause.evidence).toEqual(withoutCause.evidence);
  });
});
