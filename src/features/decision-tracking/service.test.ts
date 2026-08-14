import { describe, expect, it } from "vitest";
import { runDecisionTracking } from "@/features/decision-tracking/service";
import { createInMemoryDecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { buildRadarSituationRecordFixture, buildThesisSnapshot } from "@/features/thesis-lifecycle/test-fixtures";
import { buildDecisionProfile } from "@/features/human-action-engine/test-fixtures";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

const NOW = "2026-08-14T12:00:00.000Z";
const LATER = "2026-08-14T12:10:00.000Z";
const USER_ID = "00000000-0000-0000-0000-000000000009";

function emptyContext(overrides: Partial<HumanActionWiringContext> = {}): HumanActionWiringContext {
  return {
    decisionProfile: buildDecisionProfile(),
    positionsBySymbol: new Map(),
    hasDeployableCapital: true,
    deployableCapitalContext: null,
    ...overrides,
  };
}

function ownedRecord(overrides: Partial<RadarSituationRecord> = {}): RadarSituationRecord {
  return buildRadarSituationRecordFixture({
    primarySymbol: "AAPL",
    thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    personalRelevance: {
      relevanceClass: "DIRECTLY_AFFECTS_YOU",
      isHeld: true,
      isWatchlisted: false,
      portfolioWeightPercent: 8,
      riskAlignment: "ALIGNED",
      horizonAlignment: "ALIGNED",
      reasonCodes: [],
    },
    ...overrides,
  });
}

function unownedWatchedRecord(overrides: Partial<RadarSituationRecord> = {}): RadarSituationRecord {
  return buildRadarSituationRecordFixture({
    radarSituationId: "radar:asset_move:asset:NVDA:movement:5D",
    identityKey: "asset_move:asset:NVDA:movement:5D",
    primarySymbol: "NVDA",
    affectedAssets: ["NVDA"],
    thesis: buildThesisSnapshot({ state: "CONFIRMED" }),
    decisionGuidance: {
      setupQuality: { score: 85, band: "HIGH_QUALITY", hardGateApplied: false, reasonCodes: [] },
      actionConfidence: { score: 85, band: "HIGH", reasonCodes: [] },
      action: "INVESTIGATE",
      strongActionEligibility: "ELIGIBLE",
      positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
      reasonCodes: [],
    },
    ...overrides,
  });
}

describe("runDecisionTracking — eligibility (Phase 35)", () => {
  it("skips records with no primarySymbol and records that are neither owned nor decision-guidance-bearing", async () => {
    const repository = createInMemoryDecisionTrackingRepository();
    const noSymbol = buildRadarSituationRecordFixture({ primarySymbol: null });
    const boringUnowned = buildRadarSituationRecordFixture({ primarySymbol: "TSLA", personalRelevance: undefined, decisionGuidance: undefined });

    const result = await runDecisionTracking({
      userId: USER_ID,
      now: NOW,
      records: [noSymbol, boringUnowned],
      humanActionContext: emptyContext(),
      repository,
    });

    expect(result.evaluatedSymbols).toEqual([]);
    expect(result.persisted).toBe(true);
  });

  it("evaluates an owned position and a decision-guidance-bearing unowned symbol", async () => {
    const repository = createInMemoryDecisionTrackingRepository();
    const result = await runDecisionTracking({
      userId: USER_ID,
      now: NOW,
      records: [ownedRecord(), unownedWatchedRecord()],
      humanActionContext: emptyContext(),
      repository,
    });

    expect(result.evaluatedSymbols.sort()).toEqual(["AAPL", "NVDA"]);
    expect(result.persisted).toBe(true);
    expect(result.snapshots).toHaveLength(2);
  });
});

describe("runDecisionTracking — persistence + first-evaluation baseline (Phase 8)", () => {
  it("first run produces snapshots but zero material transitions (baseline)", async () => {
    const repository = createInMemoryDecisionTrackingRepository();
    const result = await runDecisionTracking({
      userId: USER_ID,
      now: NOW,
      records: [ownedRecord()],
      humanActionContext: emptyContext(),
      repository,
    });

    expect(result.materialTransitions).toHaveLength(0);
    const stored = await repository.getLatestSnapshot(USER_ID, "AAPL");
    expect(stored?.version).toBe(1);
  });
});

describe("runDecisionTracking — no-op re-evaluation produces no history spam (Phase 9/33/40)", () => {
  it("running twice with the same real inputs updates the snapshot version but appends zero events", async () => {
    const repository = createInMemoryDecisionTrackingRepository();
    const context = emptyContext();
    const records = [ownedRecord()];

    await runDecisionTracking({ userId: USER_ID, now: NOW, records, humanActionContext: context, repository });
    const second = await runDecisionTracking({ userId: USER_ID, now: LATER, records, humanActionContext: context, repository });

    expect(second.materialTransitions).toHaveLength(0);
    const stored = await repository.getLatestSnapshot(USER_ID, "AAPL");
    expect(stored?.version).toBe(2);
    const events = await repository.listRecentEvents(USER_ID, {});
    expect(events).toHaveLength(0);
  });
});

describe("runDecisionTracking — fail-closed on unavailable repository state (Phase 30)", () => {
  it("reports persisted:false and a warning when loading previous state throws, and writes nothing", async () => {
    const repository = createInMemoryDecisionTrackingRepository();
    const brokenRepository = {
      ...repository,
      listLatestSnapshots: async () => {
        throw new Error("connection refused");
      },
    };

    const result = await runDecisionTracking({
      userId: USER_ID,
      now: NOW,
      records: [ownedRecord()],
      humanActionContext: emptyContext(),
      repository: brokenRepository,
    });

    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("previous-state-unavailable");
    const stored = await repository.getLatestSnapshot(USER_ID, "AAPL");
    expect(stored).toBeNull();
  });
});
