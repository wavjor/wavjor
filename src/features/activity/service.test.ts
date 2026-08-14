import { describe, expect, it } from "vitest";
import { createInMemoryDecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { createInMemoryRadarRepository } from "@/features/radar-engine/in-memory-repository";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import { getRecentActivityForUser, getSymbolActivityDetail, withCurrentActionNow } from "@/features/activity/service";
import type { DecisionTransition } from "@/features/decision-tracking/types";
import type { RadarHistoryEvent } from "@/features/radar-engine/types";

const USER = "user-1";

function transition(overrides: Partial<DecisionTransition> = {}): DecisionTransition {
  return {
    userId: USER,
    symbol: "AAPL",
    eventId: `${USER}:AAPL:t:2`,
    from: "HOLD",
    to: "CONSIDER_SELLING",
    changed: true,
    material: true,
    severity: "HIGH",
    reasonCodes: ["THESIS_HEALTH_DETERIORATED"],
    explanation: "The thesis weakened.",
    occurredAt: "2026-08-14T20:00:00.000Z",
    previousObservedAt: "2026-08-14T19:00:00.000Z",
    thesisHealthDelta: -20,
    pnlContext: null,
    criticalOverride: false,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
    ...overrides,
  };
}

function historyEvent(overrides: Partial<RadarHistoryEvent> = {}): RadarHistoryEvent {
  return {
    eventId: "radar:asset:AAPL:h:0",
    radarSituationId: "radar:asset:AAPL",
    occurredAt: "2026-08-14T19:30:00.000Z",
    previousLifecycle: "ACTIVE",
    newLifecycle: "STRENGTHENING",
    previousSeverityBand: "NORMAL",
    newSeverityBand: "IMPORTANT",
    previousSeverityScore: 40,
    newSeverityScore: 60,
    previousRelevanceTier: "OWNED",
    newRelevanceTier: "OWNED",
    previousTimeSensitivity: "ROUTINE",
    newTimeSensitivity: "ROUTINE",
    previousFreshness: "FRESH",
    newFreshness: "FRESH",
    evidenceAdded: ["ev:1"],
    evidenceRemoved: [],
    signalChange: null,
    reasonCodes: [],
    resolutionReason: null,
    invalidationReason: null,
    ...overrides,
  };
}

describe("getRecentActivityForUser", () => {
  it("returns decision_events only, newest first", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    await repo.appendEvent(USER, transition({ eventId: "e1", occurredAt: "2026-08-14T18:00:00.000Z" }));
    await repo.appendEvent(USER, transition({ eventId: "e2", occurredAt: "2026-08-14T20:00:00.000Z" }));

    const page = await getRecentActivityForUser(USER, {}, repo);
    expect(page.items.map((i) => i.sourceEventId)).toEqual(["e2", "e1"]);
    expect(page.items.every((i) => i.category === "ACTION_CHANGED")).toBe(true);
  });

  it("paginates with an opaque cursor that round-trips", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    for (let i = 0; i < 5; i++) {
      await repo.appendEvent(
        USER,
        transition({ eventId: `e${i}`, occurredAt: `2026-08-14T1${i}:00:00.000Z` }),
      );
    }
    const page1 = await getRecentActivityForUser(USER, { limit: 2 }, repo);
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await getRecentActivityForUser(USER, { limit: 2, cursor: page1.nextCursor }, repo);
    expect(page2.items).toHaveLength(2);
    const allIds = [...page1.items, ...page2.items].map((i) => i.eventId);
    expect(new Set(allIds).size).toBe(4); // no overlap between pages
  });

  it("a different user's events never leak into this user's activity (RLS-adjacent scoping)", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    await repo.appendEvent(USER, transition({ eventId: "mine" }));
    await repo.appendEvent("other-user", transition({ userId: "other-user", eventId: "theirs" }));

    const page = await getRecentActivityForUser(USER, {}, repo);
    expect(page.items.map((i) => i.sourceEventId)).toEqual(["mine"]);
  });
});

describe("getSymbolActivityDetail", () => {
  it("merges decision_events and radar_history for one symbol, newest first", async () => {
    const decisionTracking = createInMemoryDecisionTrackingRepository();
    const radar = createInMemoryRadarRepository();
    await decisionTracking.appendEvent(
      USER,
      transition({ eventId: "e1", occurredAt: "2026-08-14T20:00:00.000Z" }),
    );
    const situation = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAPL",
      primarySymbol: "AAPL",
    });
    await radar.saveSituation(USER, situation);
    await radar.appendHistoryEvents(USER, [
      historyEvent({ eventId: "radar:asset:AAPL:h:0", occurredAt: "2026-08-14T19:00:00.000Z" }),
    ]);

    const page = await getSymbolActivityDetail(USER, "AAPL", {}, { decisionTracking, radar });
    expect(page.items.map((i) => i.sourceType)).toEqual(["DECISION_EVENT", "RADAR_HISTORY"]);
  });

  it("deduplicates by source lineage, never naive same-minute collapsing of genuinely distinct events", async () => {
    const decisionTracking = createInMemoryDecisionTrackingRepository();
    const radar = createInMemoryRadarRepository();
    const situation = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAPL",
      primarySymbol: "AAPL",
    });
    await radar.saveSituation(USER, situation);
    // Two genuinely distinct radar history events in the same minute.
    await radar.appendHistoryEvents(USER, [
      historyEvent({ eventId: "radar:asset:AAPL:h:0", occurredAt: "2026-08-14T19:00:00.000Z" }),
      historyEvent({
        eventId: "radar:asset:AAPL:h:1",
        occurredAt: "2026-08-14T19:00:30.000Z",
        newLifecycle: "WEAKENING",
      }),
    ]);

    const page = await getSymbolActivityDetail(USER, "AAPL", {}, { decisionTracking, radar });
    expect(page.items).toHaveLength(2);
  });

  it("a symbol with no matching Radar situation still returns its decision_events", async () => {
    const decisionTracking = createInMemoryDecisionTrackingRepository();
    const radar = createInMemoryRadarRepository();
    await decisionTracking.appendEvent(USER, transition({ symbol: "GOOGL", eventId: "e1" }));

    const page = await getSymbolActivityDetail(USER, "GOOGL", {}, { decisionTracking, radar });
    expect(page.items).toHaveLength(1);
    expect(page.items[0].sourceType).toBe("DECISION_EVENT");
  });
});

describe("withCurrentActionNow", () => {
  it("threads the canonical current DecisionSnapshot action onto each item, never re-deriving it from history", async () => {
    const decisionTracking = createInMemoryDecisionTrackingRepository();
    await decisionTracking.saveSnapshot(
      USER,
      buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", version: 5 }),
    );
    const page = {
      items: [
        {
          ...historyToActivityStub(),
          symbol: "AAPL",
          actionAtEvent: "CONSIDER_SELLING" as const,
          currentActionNow: null,
        },
      ],
      nextCursor: null,
    };

    const result = await withCurrentActionNow(page, USER, decisionTracking);
    expect(result.items[0].actionAtEvent).toBe("CONSIDER_SELLING"); // historical truth, untouched
    expect(result.items[0].currentActionNow).toBe("HOLD"); // current canonical truth, separately resolved
  });
});

function historyToActivityStub() {
  return {
    eventId: "decision:x",
    userId: USER,
    symbol: "AAPL",
    occurredAt: "2026-08-14T20:00:00.000Z",
    category: "ACTION_CHANGED" as const,
    severity: "HIGH" as const,
    title: "t",
    summary: "s",
    previousAction: "HOLD" as const,
    decisionBasis: null,
    reasonCodes: [],
    sourceType: "DECISION_EVENT" as const,
    sourceEventId: "x",
    isMaterial: true as const,
    groupKey: "DECISION_EVENT:AAPL",
  };
}
