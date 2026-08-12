import { describe, expect, it } from "vitest";
import { buildEvidenceView } from "@/features/evidence-view/builder";
import {
  buildCauseSnapshot,
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";
import type { CauseDriver } from "@/features/cause-attribution/types";

function buildDriver(overrides: Partial<CauseDriver> = {}): CauseDriver {
  return {
    driverType: "MOMENTUM",
    isCatalystLike: false,
    evidenceRefId: "ref-1",
    family: "market",
    direction: "POSITIVE",
    effectiveAt: "2026-08-10T00:00:00.000Z",
    observedAt: "2026-08-10T00:00:00.000Z",
    provenance: "LIVE",
    isSimulated: false,
    supportScore: 60,
    timing: "EVENT_DURING_MOVE",
    temporalFit: "STRONG",
    reasonCode: "fixture",
    headline: null,
    sourceName: null,
    sourceUrl: null,
    rawMetricValue: 8.5,
    benchmarkSymbol: "SPX",
    ...overrides,
  };
}

describe("evidence-view/builder — buildEvidenceView", () => {
  it("1. surfaces cause classification, thesis, and decision guidance verbatim — never recomputes them", () => {
    const situation = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ classification: "LIKELY_DRIVER" }),
      thesis: buildThesisSnapshot({ state: "CONFIRMING", confirmationScore: 55 }),
    });
    const view = buildEvidenceView(situation);
    expect(view.causeClassification).toBe("LIKELY_DRIVER");
    expect(view.thesisState).toBe("CONFIRMING");
    expect(view.confirmationScore).toBe(55);
  });

  it("2. CAUSE_UNKNOWN is never hidden — it's the honest default when cause is null", () => {
    const situation = buildRadarSituationRecordFixture({ cause: null });
    const view = buildEvidenceView(situation);
    expect(view.causeClassification).toBe("CAUSE_UNKNOWN");
    expect(view.primaryDriver).toBeNull();
  });

  it("3. real momentum metric is extracted from a MOMENTUM-type driver's rawMetricValue", () => {
    const situation = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        primaryDriver: buildDriver({
          driverType: "MOMENTUM",
          rawMetricValue: 12.3,
          benchmarkSymbol: "SPX",
        }),
      }),
    });
    const view = buildEvidenceView(situation);
    expect(view.momentum).toEqual({
      value: 12.3,
      benchmarkSymbol: "SPX",
      observedAt: "2026-08-10T00:00:00.000Z",
      isSimulated: false,
    });
  });

  it("4. missing data stays missing — relativeStrength/volume/sectorProxy are null when no matching driver exists", () => {
    const situation = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ primaryDriver: buildDriver({ driverType: "MOMENTUM" }) }),
    });
    const view = buildEvidenceView(situation);
    expect(view.relativeStrength).toBeNull();
    expect(view.volume).toBeNull();
    expect(view.sectorProxy).toBeNull();
  });

  it("5. contradictions are preserved, never hidden", () => {
    const situation = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({
        contradictingEvidence: [
          {
            evidenceRefId: "ref-x",
            driverType: "MOMENTUM",
            direction: "NEGATIVE",
            reasonCode: "fixture",
          },
        ],
      }),
    });
    const view = buildEvidenceView(situation);
    expect(view.contradictions).toHaveLength(1);
    expect(
      view.invalidationConditions.some((code) => code.includes("contradicting-evidence")),
    ).toBe(true);
  });

  it("6. invalidation conditions flag a CONTRADICTORY direction fit", () => {
    const situation = buildRadarSituationRecordFixture({
      cause: buildCauseSnapshot({ directionFit: "CONTRADICTORY" }),
    });
    const view = buildEvidenceView(situation);
    expect(view.invalidationConditions).toContain(
      "invalidation:contradicting-cause-evidence-present",
    );
  });

  it("7. confirmation conditions report the real point gap to the confirmation threshold", () => {
    const situation = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP", confirmationScore: 40 }),
    });
    const view = buildEvidenceView(situation);
    expect(view.confirmationConditions[0]).toBe(
      "confirmation:needs-additional-evidence:25-points-to-threshold",
    );
  });

  it("8. watchNext degrades honestly when Decision Guidance never ran", () => {
    const situation = buildRadarSituationRecordFixture({ decisionGuidance: undefined });
    const view = buildEvidenceView(situation);
    expect(view.watchNext).toEqual(["watch-next:decision-guidance-unavailable"]);
    expect(view.action).toBeNull();
  });

  it("9. determinism — identical input produces an identical view", () => {
    const situation = buildRadarSituationRecordFixture();
    expect(buildEvidenceView(situation)).toEqual(buildEvidenceView(situation));
  });
});
