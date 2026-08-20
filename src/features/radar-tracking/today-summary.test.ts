import { describe, expect, it } from "vitest";
import {
  buildTodayRadarMessage,
  selectTodayCandidates,
  selectTodayPortfolioPlan,
  summarizeTodayRadarActivity,
} from "@/features/radar-tracking/today-summary";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";
import { buildHumanActionPresentationFromSnapshot } from "@/features/decision-tracking/presentation";
import type {
  RadarCandidateItem,
  RadarOpportunityItem,
  RadarOwnedItem,
} from "@/features/radar-tracking/types";

const NOW = "2026-08-19T15:00:00.000Z";

function buildOwned(overrides: Partial<RadarOwnedItem> = {}): RadarOwnedItem {
  return {
    symbol: "AAPL",
    name: "Apple Inc.",
    action: "HOLD",
    presentation: buildHumanActionPresentationFromSnapshot(
      buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD" }),
    ),
    position: { value: 4200, weightPercent: 15, pnlValue: 300, pnlPercent: 7.9 },
    isConcentrated: false,
    lastTransition: null,
    lastEvaluatedAt: null,
    ...overrides,
  };
}

function buildOpportunity(overrides: Partial<RadarOpportunityItem> = {}): RadarOpportunityItem {
  return {
    symbol: "NVDA",
    transition: {
      headline: "Decision changed",
      subheadline: "Wait → Consider buying",
      explanation: "Evidence improved.",
      occurredAt: NOW,
      severity: "MEDIUM",
      toAction: "CONSIDER_BUYING",
    },
    reason: "Evidence improved.",
    severity: "MEDIUM",
    whyImportantLabel: "A meaningful change.",
    recommendedAction: "CONSIDER_BUYING",
    recommendedAmount: null,
    presentation: null,
    ...overrides,
  };
}

describe("summarizeTodayRadarActivity", () => {
  it("counts owned transitions and opportunities that occurred today only", () => {
    const owned = [
      buildOwned({
        symbol: "AAPL",
        lastTransition: {
          headline: "Decision changed",
          subheadline: "Consider adding → Hold",
          explanation: "x",
          occurredAt: NOW,
          severity: "MEDIUM",
          toAction: "HOLD",
        },
      }),
      buildOwned({
        symbol: "MSFT",
        lastTransition: {
          headline: "Decision changed",
          subheadline: "Hold → Consider reducing",
          explanation: "x",
          occurredAt: "2026-08-10T00:00:00.000Z", // not today
          severity: "HIGH",
          toAction: "CONSIDER_REDUCING",
        },
      }),
    ];
    const opportunities = [
      buildOpportunity({ transition: { ...buildOpportunity().transition, occurredAt: NOW } }),
    ];

    const result = summarizeTodayRadarActivity({ owned, opportunities, nowIso: NOW });

    expect(result.ownedChangesToday).toBe(1);
    expect(result.newOpportunitiesToday).toBe(1);
  });

  it("flags a risk change when today's owned transition landed on a negative/caution tone", () => {
    const riskyPresentation = buildHumanActionPresentationFromSnapshot(
      buildDecisionSnapshotFixture({ symbol: "AAPL", action: "CONSIDER_REDUCING" }),
    );
    const owned = [
      buildOwned({
        action: "CONSIDER_REDUCING",
        presentation: riskyPresentation,
        lastTransition: {
          headline: "Decision changed",
          subheadline: "Hold → Consider reducing",
          explanation: "x",
          occurredAt: NOW,
          severity: "HIGH",
          toAction: "CONSIDER_REDUCING",
        },
      }),
    ];

    const result = summarizeTodayRadarActivity({ owned, opportunities: [], nowIso: NOW });

    expect(result.riskChangesToday).toBe(1);
  });
});

describe("buildTodayRadarMessage", () => {
  it("prioritizes risk over everything else", () => {
    const message = buildTodayRadarMessage({
      ownedChangesToday: 3,
      riskChangesToday: 1,
      newOpportunitiesToday: 2,
    });
    expect(message).toMatch(/worth your attention/i);
  });

  it("mentions a new opportunity when there's no risk", () => {
    const message = buildTodayRadarMessage({
      ownedChangesToday: 0,
      riskChangesToday: 0,
      newOpportunitiesToday: 1,
    });
    expect(message).toMatch(/new opportunity/i);
  });

  it("mentions the count of plan changes when there's no risk/opportunity", () => {
    const message = buildTodayRadarMessage({
      ownedChangesToday: 2,
      riskChangesToday: 0,
      newOpportunitiesToday: 0,
    });
    expect(message).toContain("2 important changes");
  });

  it("uses singular phrasing for exactly one change", () => {
    const message = buildTodayRadarMessage({
      ownedChangesToday: 1,
      riskChangesToday: 0,
      newOpportunitiesToday: 0,
    });
    expect(message).toContain("1 important change ");
  });

  it("is an honest no-change message when nothing happened", () => {
    const message = buildTodayRadarMessage({
      ownedChangesToday: 0,
      riskChangesToday: 0,
      newOpportunitiesToday: 0,
    });
    expect(message).toMatch(/no changes/i);
  });
});

describe("selectTodayPortfolioPlan", () => {
  it("orders sell > reduce > add > important hold", () => {
    const importantHold = {
      headline: "x",
      subheadline: "x",
      explanation: "x",
      occurredAt: NOW,
      severity: "LOW" as const,
      toAction: "HOLD" as const,
    };
    const items = [
      buildOwned({ symbol: "HOLD1", action: "HOLD", lastTransition: importantHold }),
      buildOwned({ symbol: "ADD1", action: "CONSIDER_ADDING" }),
      buildOwned({ symbol: "SELL1", action: "CONSIDER_SELLING" }),
      buildOwned({ symbol: "REDUCE1", action: "CONSIDER_REDUCING" }),
    ];

    const result = selectTodayPortfolioPlan(items, 4);

    expect(result.map((item) => item.symbol)).toEqual(["SELL1", "REDUCE1", "ADD1", "HOLD1"]);
  });

  it("never includes NO_ACTION_NEEDED", () => {
    const items = [buildOwned({ symbol: "X", action: "NO_ACTION_NEEDED" })];
    expect(selectTodayPortfolioPlan(items)).toHaveLength(0);
  });

  it("includes a HOLD with no lastTransition — a real owned position, not fabricated", () => {
    const items = [buildOwned({ symbol: "X", action: "HOLD", lastTransition: null })];
    expect(selectTodayPortfolioPlan(items).map((item) => item.symbol)).toEqual(["X"]);
  });

  it("regression: an onboarding-imported holding (HOLD, never transitioned) still appears in Today's plan", () => {
    // Mirrors a freshly onboarded user: one real owned position, evaluated
    // for the first time (action HOLD), with no MATERIAL decision-tracking
    // transition yet recorded (lastTransition: null) since there is no prior
    // snapshot to transition from. Portfolio and Radar Owned already show
    // this holding; Today's plan must show the same authoritative holding
    // instead of "You don't have any active positions yet."
    const importedHolding = buildOwned({
      symbol: "AAPL",
      action: "HOLD",
      lastTransition: null,
    });
    const result = selectTodayPortfolioPlan([importedHolding]);
    expect(result).toHaveLength(1);
    expect(result[0]?.symbol).toBe("AAPL");
  });

  it("caps at max", () => {
    const items = [1, 2, 3, 4, 5].map((n) =>
      buildOwned({ symbol: `S${n}`, action: "CONSIDER_REDUCING" }),
    );
    expect(selectTodayPortfolioPlan(items, 3)).toHaveLength(3);
  });
});

describe("selectTodayCandidates", () => {
  function buildCandidate(overrides: Partial<RadarCandidateItem> = {}): RadarCandidateItem {
    return {
      symbol: "META",
      action: "WAIT",
      presentation: buildHumanActionPresentationFromSnapshot(
        buildDecisionSnapshotFixture({ symbol: "META", action: "WAIT" }),
      ),
      lastCheckedAt: NOW,
      ...overrides,
    };
  }

  it("prefers CONSIDER_BUYING candidates over WAIT ones", () => {
    const items = [
      buildCandidate({ symbol: "WAIT1", action: "WAIT" }),
      buildCandidate({ symbol: "BUY1", action: "CONSIDER_BUYING" }),
    ];

    const result = selectTodayCandidates(items);

    expect(result.map((item) => item.symbol)).toEqual(["BUY1"]);
  });

  it("falls back to the strongest (highest confidence) WAIT items when no CONSIDER_BUYING exists", () => {
    const weak = buildCandidate({
      symbol: "WEAK",
      presentation: { ...buildCandidate().presentation!, confidencePercent: 20 },
    });
    const strong = buildCandidate({
      symbol: "STRONG",
      presentation: { ...buildCandidate().presentation!, confidencePercent: 80 },
    });

    const result = selectTodayCandidates([weak, strong]);

    expect(result.map((item) => item.symbol)).toEqual(["STRONG", "WEAK"]);
  });

  it("caps at max", () => {
    const items = [1, 2, 3, 4].map((n) =>
      buildCandidate({ symbol: `B${n}`, action: "CONSIDER_BUYING" }),
    );
    expect(selectTodayCandidates(items, 3)).toHaveLength(3);
  });
});
