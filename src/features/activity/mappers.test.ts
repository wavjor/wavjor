import { describe, expect, it } from "vitest";
import { mapDecisionTransitionToActivity, mapRadarHistoryEventToActivity } from "@/features/activity/mappers";
import type { DecisionTransition } from "@/features/decision-tracking/types";
import type { RadarHistoryEvent } from "@/features/radar-engine/types";

function transition(overrides: Partial<DecisionTransition> = {}): DecisionTransition {
  return {
    userId: "user-1",
    symbol: "AAPL",
    eventId: "user-1:AAPL:t:2",
    from: "HOLD",
    to: "CONSIDER_SELLING",
    changed: true,
    material: true,
    severity: "HIGH",
    reasonCodes: ["THESIS_HEALTH_DETERIORATED"],
    explanation: "The thesis weakened enough to warrant reconsidering this position.",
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
    eventId: "radar:asset:AAPL:h:3",
    radarSituationId: "radar:asset:AAPL",
    occurredAt: "2026-08-14T20:00:00.000Z",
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
    reasonCodes: ["radar:strengthened"],
    resolutionReason: null,
    invalidationReason: null,
    ...overrides,
  };
}

describe("mapDecisionTransitionToActivity", () => {
  it("maps a material action transition to ACTION_CHANGED with the engine's own explanation verbatim", () => {
    const activity = mapDecisionTransitionToActivity(transition());
    expect(activity.category).toBe("ACTION_CHANGED");
    expect(activity.severity).toBe("HIGH");
    expect(activity.title).toBe("Hold → Consider selling");
    expect(activity.summary).toBe("The thesis weakened enough to warrant reconsidering this position.");
    expect(activity.previousAction).toBe("HOLD");
    expect(activity.actionAtEvent).toBe("CONSIDER_SELLING");
    expect(activity.sourceType).toBe("DECISION_EVENT");
    expect(activity.isMaterial).toBe(true);
  });

  it("prefixes the event id with its source so it can never collide with a radar-sourced id", () => {
    const activity = mapDecisionTransitionToActivity(transition({ eventId: "x:1" }));
    expect(activity.eventId).toBe("decision:x:1");
  });
});

describe("mapRadarHistoryEventToActivity", () => {
  it("STRENGTHENING maps to THESIS_STRENGTHENED", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ newLifecycle: "STRENGTHENING" }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("THESIS_STRENGTHENED");
    expect(activity.summary).toContain("strengthened");
  });

  it("WEAKENING maps to THESIS_WEAKENED", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ newLifecycle: "WEAKENING", evidenceAdded: [], evidenceRemoved: ["ev:2"] }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("THESIS_WEAKENED");
  });

  it("a transition back to ACTIVE/STRENGTHENING from a previously WEAKENING/INVALIDATED state is THESIS_RECOVERED, not re-labeled as a fresh strengthen", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ previousLifecycle: "WEAKENING", newLifecycle: "ACTIVE" }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("THESIS_RECOVERED");
  });

  it("INVALIDATED maps to THESIS_INVALIDATED and surfaces the real invalidation reason", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ newLifecycle: "INVALIDATED", invalidationReason: "Evidence contradicted the thesis." }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("THESIS_INVALIDATED");
    expect(activity.summary).toBe("Evidence contradicted the thesis.");
  });

  it("RESOLVED maps to SETUP_RESOLVED", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ newLifecycle: "RESOLVED", resolutionReason: "Price target reached." }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("SETUP_RESOLVED");
    expect(activity.summary).toBe("Price target reached.");
  });

  it("NEW → ACTIVE maps to SETUP_CONFIRMED", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ previousLifecycle: "NEW", newLifecycle: "ACTIVE" }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("SETUP_CONFIRMED");
  });

  it("an unchanged lifecycle with a real evidence delta is IMPORTANT_EVIDENCE_CHANGE, not silently dropped", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent({ previousLifecycle: "ACTIVE", newLifecycle: "ACTIVE", evidenceAdded: ["ev:9"] }),
      userId: "user-1",
      symbol: "AAPL",
    });
    expect(activity.category).toBe("IMPORTANT_EVIDENCE_CHANGE");
  });

  it("carries the symbol through even though RadarHistoryEvent itself has no symbol field", () => {
    const activity = mapRadarHistoryEventToActivity({
      event: historyEvent(),
      userId: "user-1",
      symbol: "TSLA",
    });
    expect(activity.symbol).toBe("TSLA");
    expect(activity.groupKey).toBe("RADAR_HISTORY:TSLA");
  });
});
