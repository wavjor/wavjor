import { describe, expect, it } from "vitest";
import { assessSignals } from "@/features/signal-engine/assessment";
import {
  buildEngineInput,
  buildSituation,
  FIXTURE_EVALUATED_AT,
} from "@/features/signal-engine/test-fixtures";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";

/**
 * Market Intelligence V2 Phase 3K — Signal Engine integration (test #25).
 * Confirms Signal Engine ATTACHES an already-computed cause result to the
 * matching signal, never recomputes cause logic of its own, and that
 * existing lifecycle/compliance/action-direction behavior is completely
 * unaffected by the new field's presence.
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
      observedAt: FIXTURE_EVALUATED_AT,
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
    confidenceScore: 85,
    temporalFit: "STRONG",
    directionFit: "ALIGNED",
    evidenceCoverage: "MODERATE",
    reasonCodes: ["gate:likely-driver-cleared"],
    observedAt: FIXTURE_EVALUATED_AT,
    isSimulated: false,
    provenance: "LIVE",
    ...overrides,
  };
}

describe("Signal Engine — Cause Attribution integration (Phase 3K)", () => {
  it("attaches the matching cause result to the signal anchored on that situation", () => {
    const input = buildEngineInput({ causeAttributions: [buildCauseResult()] });
    const [signal] = assessSignals(input);

    expect(signal.symbol).toBe("AAPL");
    expect(signal.cause).not.toBeNull();
    expect(signal.cause?.classification).toBe("LIKELY_DRIVER");
    expect(signal.cause?.primaryDriver?.driverType).toBe("LEGAL");
    expect(signal.cause?.primaryDriver?.headline).toBe("Apple faces class action lawsuit");
  });

  it("cause is null when no matching cause result exists — never fabricated", () => {
    const input = buildEngineInput({ causeAttributions: [] });
    const [signal] = assessSignals(input);
    expect(signal.cause).toBeNull();
  });

  it("cause is null when causeAttributions is omitted entirely — backward compatible with every pre-Phase-3 caller", () => {
    const input = buildEngineInput();
    delete (input as { causeAttributions?: unknown }).causeAttributions;
    const [signal] = assessSignals(input);
    expect(signal.cause).toBeNull();
  });

  it("a cause result for a DIFFERENT situation id never leaks onto an unrelated signal", () => {
    const input = buildEngineInput({
      causeAttributions: [
        buildCauseResult({ situationId: "fus:asset_move:asset:MSFT:movement:5D" }),
      ],
    });
    const [signal] = assessSignals(input);
    expect(signal.cause).toBeNull();
  });

  it("does not change direction/strength/action-direction/compliance — cause is purely additive (regression)", () => {
    const withoutCause = assessSignals(buildEngineInput({ causeAttributions: [] }))[0];
    const withCause = assessSignals(
      buildEngineInput({ causeAttributions: [buildCauseResult()] }),
    )[0];

    expect(withCause.direction).toBe(withoutCause.direction);
    expect(withCause.strength).toEqual(withoutCause.strength);
    expect(withCause.actionDirection).toBe(withoutCause.actionDirection);
    expect(withCause.compliance).toEqual(withoutCause.compliance);
    expect(withCause.evidence).toEqual(withoutCause.evidence);
  });

  it("never attaches cause from a CONTEXTUAL (non-primary) evidence ref — only the signal's own anchoring situation", () => {
    // A second, unrelated situation where AAPL is only CONTEXTUAL (e.g. a
    // sector move affecting many assets) must never donate its cause read
    // to AAPL's own signal.
    const contextualSituation = buildSituation({
      id: "fus:sector_move:sector:technology:movement:5D",
      situationType: "SECTOR_MOVE",
      primaryEntity: null,
      affectedAssets: ["AAPL", "MSFT"],
    });
    const input = buildEngineInput({
      situations: [buildSituation(), contextualSituation],
      causeAttributions: [
        buildCauseResult({ situationId: "fus:sector_move:sector:technology:movement:5D" }),
      ],
    });
    const [signal] = assessSignals(input);
    expect(signal.cause).toBeNull();
  });
});
