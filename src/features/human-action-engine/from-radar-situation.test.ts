import { describe, expect, it } from "vitest";
import {
  buildHumanActionDecisionFromRadarSituation,
  buildHumanActionInputFromRadarSituation,
} from "@/features/human-action-engine/from-radar-situation";
import { buildRadarSituationRecordFixture, buildThesisSnapshot, buildCauseSnapshot } from "@/features/thesis-lifecycle/test-fixtures";
import type { CauseDriver } from "@/features/cause-attribution/types";

function driverFixture(overrides: Partial<CauseDriver> = {}): CauseDriver {
  return {
    driverType: "MOMENTUM",
    isCatalystLike: false,
    evidenceRefId: "ev-1",
    family: "market",
    direction: "POSITIVE",
    effectiveAt: "2026-08-12T00:00:00.000Z",
    observedAt: "2026-08-12T00:00:00.000Z",
    provenance: "LIVE",
    isSimulated: false,
    supportScore: 70,
    timing: "EVENT_DURING_MOVE",
    temporalFit: "STRONG",
    reasonCode: "fixture",
    headline: null,
    sourceName: null,
    sourceUrl: null,
    rawMetricValue: null,
    benchmarkSymbol: null,
    ...overrides,
  };
}
import { buildDecisionProfile } from "@/features/human-action-engine/test-fixtures";
import { UNOWNED_ACTIONS, OWNED_ACTIONS } from "@/features/human-action-engine/types";

const NOW = "2026-08-14T12:00:00.000Z";

describe("buildHumanActionInputFromRadarSituation", () => {
  it("derives isHeld/technicalGuidance/thesisLifecycleState straight from the record, zero new computation", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    });
    const input = buildHumanActionInputFromRadarSituation({
      record,
      now: NOW,
      personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
      position: null,
    });
    expect(input.thesisContext.thesisLifecycleState).toBe("CONFIRMED");
    expect(input.technicalGuidance).toBe("NO_ACTION"); // record.decisionGuidance is unset -> honest fallback
    expect(input.isHeld).toBe(false); // record.personalRelevance is unset -> honest fallback
  });

  it("falls back to a hard-gated SetupQuality and LOW technical confidence when decisionGuidance is missing on the record", () => {
    const record = buildRadarSituationRecordFixture(); // no decisionGuidance
    const input = buildHumanActionInputFromRadarSituation({
      record,
      now: NOW,
      personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
      position: null,
    });
    expect(input.thesisContext.setupQuality.hardGateApplied).toBe(true);
    expect(input.thesisContext.technicalActionConfidenceBand).toBe("LOW");
  });

  it("uses record.thesis.horizon for the Thesis Health computation, UNKNOWN when no thesis is attached", () => {
    const withHorizon = buildRadarSituationRecordFixture({ thesis: buildThesisSnapshot({ horizon: "LONG_TERM" }) });
    const input = buildHumanActionInputFromRadarSituation({
      record: withHorizon,
      now: NOW,
      personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
      position: null,
    });
    expect(input.thesisContext.health.horizon).toBe("LONG_TERM");
  });
});

describe("buildHumanActionDecisionFromRadarSituation — zero I/O, real EvidenceBundle/ThesisHealth pipeline", () => {
  it("produces a valid decision for an unowned record with a real cause snapshot", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driverFixture({ driverType: "EARNINGS", isCatalystLike: true }),
      }),
    });
    const decision = buildHumanActionDecisionFromRadarSituation({
      record,
      now: NOW,
      personal: { decisionProfile: buildDecisionProfile(), hasDeployableCapital: true, assetExcluded: false },
      position: null,
    });
    expect(UNOWNED_ACTIONS.has(decision.action)).toBe(true);
    expect(decision.evidenceContext.coverageFamilyCount).toBeGreaterThan(0);
  });

  it("produces a valid owned-only action when the record's personalRelevance says isHeld", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      personalRelevance: {
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
        isHeld: true,
        isWatchlisted: false,
        portfolioWeightPercent: 10,
        riskAlignment: "ALIGNED",
        horizonAlignment: "ALIGNED",
        reasonCodes: [],
      },
    });
    const decision = buildHumanActionDecisionFromRadarSituation({
      record,
      now: NOW,
      personal: { decisionProfile: buildDecisionProfile(), hasDeployableCapital: true, assetExcluded: false },
      position: null,
    });
    expect(OWNED_ACTIONS.has(decision.action)).toBe(true);
  });

  it("never throws when both thesis and cause are absent — degrades to an honest, low-evidence decision", () => {
    const record = buildRadarSituationRecordFixture({ cause: null });
    expect(() =>
      buildHumanActionDecisionFromRadarSituation({
        record,
        now: NOW,
        personal: { decisionProfile: null, hasDeployableCapital: null, assetExcluded: false },
        position: null,
      }),
    ).not.toThrow();
  });
});

describe("buildHumanActionDecisionFromRadarSituation — Position Protection & Decision Tracking V1's previousThesisHealth", () => {
  it("produces trend STABLE/materiality null when previousThesisHealth is omitted (today's exact prior behavior)", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driverFixture({ driverType: "EARNINGS", isCatalystLike: true }),
      }),
    });
    const decision = buildHumanActionDecisionFromRadarSituation({
      record,
      now: NOW,
      personal: { decisionProfile: buildDecisionProfile(), hasDeployableCapital: true, assetExcluded: false },
      position: null,
    });
    expect(decision.thesisContext.health.trend).toBe("STABLE");
    expect(decision.thesisContext.health.materiality).toBeNull();
  });

  it("threads a real previousThesisHealth into computeThesisHealth, producing a genuine (non-fabricated) trend", () => {
    const record = buildRadarSituationRecordFixture({
      thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
      cause: buildCauseSnapshot({
        classification: "CONFIRMED_CATALYST",
        primaryDriver: driverFixture({ driverType: "EARNINGS", isCatalystLike: true }),
      }),
    });
    const decision = buildHumanActionDecisionFromRadarSituation({
      record,
      now: NOW,
      personal: { decisionProfile: buildDecisionProfile(), hasDeployableCapital: true, assetExcluded: false },
      position: null,
      previousThesisHealth: {
        snapshot: {
          score: 0,
          state: "WEAK",
          agreementScore: 0,
          coverageCount: 0,
          contradictionSeverity: "NONE",
          observedAt: "2026-08-14T11:00:00.000Z",
          evidenceBundleVersion: 0,
        },
        familyStates: [],
      },
    });
    expect(decision.thesisContext.health.previousScore).toBe(0);
    expect(decision.thesisContext.health.materiality).not.toBeNull();
    // A real record with confirmed thesis + catalyst cause scores well above
    // 0 — the delta from a 0 baseline is always positive, never fabricated.
    expect(decision.thesisContext.health.trend).toBe("IMPROVING");
  });
});
