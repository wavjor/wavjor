import { describe, expect, it } from "vitest";
import {
  buildDecisionEventTimeline,
  buildWatchSummary,
  composeDashboardToday,
  MAX_PRIMARY_TODAY_ITEMS,
  selectImportantOpportunities,
} from "@/components/dashboard/today-composer";
import { buildDecisionSnapshotFixture, FIXTURE_NOW, FIXTURE_USER_ID } from "@/features/decision-tracking/test-fixtures";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";

function snapshot(overrides: Partial<DecisionSnapshot>): DecisionSnapshot {
  return buildDecisionSnapshotFixture({ version: 1, observedAt: FIXTURE_NOW, ...overrides });
}

function transition(overrides: Partial<DecisionTransition>): DecisionTransition {
  return {
    userId: FIXTURE_USER_ID,
    symbol: "TSLA",
    eventId: `${FIXTURE_USER_ID}:TSLA:t:2`,
    from: "HOLD",
    to: "CONSIDER_REDUCING",
    changed: true,
    material: true,
    severity: "HIGH",
    reasonCodes: ["THESIS_HEALTH_DETERIORATED"],
    explanation: "Thesis health deteriorated.",
    occurredAt: FIXTURE_NOW,
    previousObservedAt: "2026-08-14T11:00:00.000Z",
    thesisHealthDelta: -14,
    pnlContext: null,
    criticalOverride: false,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
    ...overrides,
  };
}

describe("composeDashboardToday — qualification (Phase 4/11/12)", () => {
  it("excludes plain HOLD/WAIT/STAY_AWAY/NO_ACTION_NEEDED with no recent transition (noise suppression)", () => {
    const snapshots = [
      snapshot({ symbol: "AAPL", action: "HOLD", owned: true }),
      snapshot({ symbol: "ARX", action: "WAIT", owned: false }),
      snapshot({ symbol: "BTC", action: "STAY_AWAY", owned: false }),
      snapshot({ symbol: "MSFT", action: "NO_ACTION_NEEDED", owned: true }),
    ];
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.displayState).toBe("calm");
    expect(today.items).toHaveLength(0);
  });

  it("includes every actionable action even without a transition", () => {
    const snapshots = [
      snapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING", owned: true }),
      snapshot({ symbol: "NVDA", action: "CONSIDER_BUYING", owned: false }),
      snapshot({ symbol: "AAPL", action: "CONSIDER_ADDING", owned: true }),
      snapshot({ symbol: "GME", action: "CONSIDER_SELLING", owned: true }),
    ];
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.items.map((i) => i.symbol).sort()).toEqual(["AAPL", "GME", "NVDA", "TSLA"]);
  });

  it("a HOLD with a real recent transition (e.g. recovery) still qualifies", () => {
    const snapshots = [snapshot({ symbol: "TSLA", action: "HOLD", owned: true })];
    const transitions = [transition({ symbol: "TSLA", from: "CONSIDER_REDUCING", to: "HOLD", recovery: true })];
    const today = composeDashboardToday({ snapshots, recentTransitions: transitions });
    expect(today.items).toHaveLength(1);
    expect(today.items[0].changedFromLabel).toBe("Changed from Consider reducing");
  });

  it("only material transitions count — a non-material one never qualifies a HOLD", () => {
    const snapshots = [snapshot({ symbol: "TSLA", action: "HOLD", owned: true })];
    const transitions = [transition({ symbol: "TSLA", from: "HOLD", to: "HOLD", material: false })];
    const today = composeDashboardToday({ snapshots, recentTransitions: transitions });
    expect(today.displayState).toBe("calm");
  });

  it("Production Decision Consistency Fix Phase 27/28 — a superseded transition (Hold->Sell->Hold) never shows a stale 'Changed from' badge", () => {
    // Only the LATEST transition (Sell -> Hold) is in the lookback window
    // here — `transition.to` (HOLD) DOES match the current snapshot action
    // (HOLD), so the badge should read "Changed from Consider selling", not
    // be suppressed. This is the CORRECT outcome for a real recovery.
    const snapshots = [snapshot({ symbol: "TSLA", action: "HOLD", owned: true })];
    const transitions = [transition({ symbol: "TSLA", from: "CONSIDER_SELLING", to: "HOLD", recovery: true })];
    const today = composeDashboardToday({ snapshots, recentTransitions: transitions });
    expect(today.items[0].changedFromLabel).toBe("Changed from Consider selling");
  });

  it("Production Decision Consistency Fix Phase 27/28 — a transition whose `to` no longer matches the current action is never shown as 'Changed from'", () => {
    // Simulates a stale/out-of-sync transition record: the lookback window
    // found a Hold -> Consider selling transition, but the CURRENT snapshot
    // action is already something else (Consider reducing) — the transition
    // no longer explains the current state and must be suppressed, not
    // shown as a misleading "Changed from Hold" next to a different action.
    const snapshots = [snapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING", owned: true })];
    const transitions = [transition({ symbol: "TSLA", from: "HOLD", to: "CONSIDER_SELLING" })];
    const today = composeDashboardToday({ snapshots, recentTransitions: transitions });
    expect(today.items[0].changedFromLabel).toBeNull();
  });
});

describe("composeDashboardToday — priority ordering (Phase 8/9)", () => {
  it("owned CONSIDER_SELLING outranks everything else", () => {
    const snapshots = [
      snapshot({ symbol: "NVDA", action: "CONSIDER_BUYING", owned: false }),
      snapshot({ symbol: "TSLA", action: "CONSIDER_SELLING", owned: true }),
      snapshot({ symbol: "AAPL", action: "CONSIDER_REDUCING", owned: true }),
    ];
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.items[0].symbol).toBe("TSLA");
  });

  it("owned CONSIDER_REDUCING outranks a material transition on another symbol", () => {
    const snapshots = [
      snapshot({ symbol: "NVDA", action: "HOLD", owned: true }),
      snapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING", owned: true }),
    ];
    const transitions = [transition({ symbol: "NVDA", from: "CONSIDER_REDUCING", to: "HOLD", recovery: true })];
    const today = composeDashboardToday({ snapshots, recentTransitions: transitions });
    expect(today.items[0].symbol).toBe("TSLA");
  });

  it("owned position needing a decision outranks an unowned Wait — even though WAIT never qualifies at all", () => {
    // The task's own named example: owned TSLA -> Consider Reducing must
    // outrank unowned CRWV -> Wait. WAIT doesn't even qualify for Today, so
    // this is true by construction, but assert the ranking explicitly too.
    const snapshots = [
      snapshot({ symbol: "CRWV", action: "WAIT", owned: false }),
      snapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING", owned: true }),
    ];
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.items.map((i) => i.symbol)).toEqual(["TSLA"]);
  });

  it("a real transition outranks a plain unowned CONSIDER_BUYING", () => {
    const snapshots = [
      snapshot({ symbol: "NVDA", action: "CONSIDER_BUYING", owned: false }), // no transition
      snapshot({ symbol: "AMD", action: "HOLD", owned: true }), // recovered via transition
    ];
    const transitions = [transition({ symbol: "AMD", from: "CONSIDER_REDUCING", to: "HOLD", recovery: true })];
    const today = composeDashboardToday({ snapshots, recentTransitions: transitions });
    expect(today.items[0].symbol).toBe("AMD");
    expect(today.items[1].symbol).toBe("NVDA");
  });

  it("unowned CONSIDER_BUYING outranks owned CONSIDER_ADDING", () => {
    const snapshots = [
      snapshot({ symbol: "AAPL", action: "CONSIDER_ADDING", owned: true }),
      snapshot({ symbol: "NVDA", action: "CONSIDER_BUYING", owned: false }),
    ];
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.items[0].symbol).toBe("NVDA");
    expect(today.items[1].symbol).toBe("AAPL");
  });
});

describe("composeDashboardToday — item cap (Phase 10)", () => {
  it("caps at MAX_PRIMARY_TODAY_ITEMS and reports the real overflow count", () => {
    const snapshots = Array.from({ length: 7 }, (_, i) =>
      snapshot({ symbol: `SYM${i}`, action: "CONSIDER_REDUCING", owned: true }),
    );
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.items).toHaveLength(MAX_PRIMARY_TODAY_ITEMS);
    expect(today.moreCount).toBe(7 - MAX_PRIMARY_TODAY_ITEMS);
  });

  it("never pads — 20 owned HOLDs with no transitions produce zero cards, not fabricated ones", () => {
    const snapshots = Array.from({ length: 20 }, (_, i) =>
      snapshot({ symbol: `H${i}`, action: "HOLD", owned: true }),
    );
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.displayState).toBe("calm");
    expect(today.items).toHaveLength(0);
  });

  it("dev-preview scenario E — many unowned Early Setup WAIT candidates never clutter Today", () => {
    const snapshots = Array.from({ length: 15 }, (_, i) =>
      snapshot({ symbol: `EARLY${i}`, action: "WAIT", owned: false }),
    );
    const today = composeDashboardToday({ snapshots, recentTransitions: [] });
    expect(today.displayState).toBe("calm");
    expect(today.items).toHaveLength(0);
    expect(today.moreCount).toBe(0); // WAIT candidates never even become "more" overflow — they belong in Opportunities/Early Signals, not Dashboard's counted queue
  });
});

describe("composeDashboardToday — calm state (Phase 13)", () => {
  it("empty snapshots produce the calm display state, not an error", () => {
    const today = composeDashboardToday({ snapshots: [], recentTransitions: [] });
    expect(today.displayState).toBe("calm");
    expect(today.moreCount).toBe(0);
  });
});

describe("selectImportantOpportunities (Phase 21/22)", () => {
  it("only unowned CONSIDER_BUYING qualifies, sorted by confidence, capped", () => {
    const snapshots = [
      snapshot({ symbol: "A", action: "CONSIDER_BUYING", owned: false, humanActionConfidenceScore: 60 }),
      snapshot({ symbol: "B", action: "CONSIDER_BUYING", owned: false, humanActionConfidenceScore: 90 }),
      snapshot({ symbol: "C", action: "WAIT", owned: false, humanActionConfidenceScore: 95 }), // Early Signal — must never appear
      snapshot({ symbol: "D", action: "CONSIDER_ADDING", owned: true, humanActionConfidenceScore: 99 }), // owned — must never appear
    ];
    const result = selectImportantOpportunities({ snapshots, excludeSymbols: new Set() });
    expect(result.map((i) => i.symbol)).toEqual(["B", "A"]);
  });

  it("excludes symbols already shown in Today (dedup)", () => {
    const snapshots = [snapshot({ symbol: "NVDA", action: "CONSIDER_BUYING", owned: false })];
    const result = selectImportantOpportunities({ snapshots, excludeSymbols: new Set(["NVDA"]) });
    expect(result).toHaveLength(0);
  });
});

describe("buildDecisionEventTimeline (Phase 15/16/17/35)", () => {
  it("renders only real material transitions, most recent first, excluding Today's own symbols", () => {
    const transitions = [
      transition({ symbol: "TSLA", occurredAt: "2026-08-14T10:00:00.000Z", from: "HOLD", to: "CONSIDER_REDUCING" }),
      transition({ symbol: "NVDA", occurredAt: "2026-08-14T12:00:00.000Z", from: "WAIT", to: "CONSIDER_BUYING" }),
      transition({ symbol: "AAPL", occurredAt: "2026-08-14T11:00:00.000Z", material: false }),
    ];
    const rows = buildDecisionEventTimeline({ recentTransitions: transitions, excludeSymbols: new Set(["TSLA"]) });
    expect(rows).toHaveLength(1);
    expect(rows[0].symbol).toBe("NVDA");
    expect(rows[0].transitionLabel).toBe("Wait → Consider buying");
  });

  it("caps at the max parameter", () => {
    const transitions = Array.from({ length: 8 }, (_, i) =>
      transition({ symbol: `S${i}`, occurredAt: `2026-08-14T0${i}:00:00.000Z` }),
    );
    const rows = buildDecisionEventTimeline({ recentTransitions: transitions, excludeSymbols: new Set(), max: 3 });
    expect(rows).toHaveLength(3);
  });

  it("Production Semantic + Risk-Fit Cleanup V1 Phase 5 — a real flip-flop (4 transitions, same symbol) collapses to ONE row, never crowding out other symbols", () => {
    const transitions = [
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T17:05:00.000Z", from: "HOLD", to: "CONSIDER_SELLING" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:25:00.000Z", from: "CONSIDER_SELLING", to: "HOLD" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:35:00.000Z", from: "HOLD", to: "CONSIDER_SELLING" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:50:00.000Z", from: "CONSIDER_SELLING", to: "HOLD" }),
      transition({ symbol: "TSLA", occurredAt: "2026-08-14T18:40:00.000Z", from: "CONSIDER_SELLING", to: "HOLD" }),
    ];
    const rows = buildDecisionEventTimeline({ recentTransitions: transitions, excludeSymbols: new Set(), max: 5 });

    const ondsRows = rows.filter((r) => r.symbol === "ONDS");
    expect(ondsRows).toHaveLength(1);
    expect(rows).toHaveLength(2); // ONDS (collapsed) + TSLA, never 5 raw rows
  });

  it("the collapsed row shows the LATEST transition, never a stale earlier one", () => {
    const transitions = [
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T17:05:00.000Z", from: "HOLD", to: "CONSIDER_SELLING" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:50:00.000Z", from: "CONSIDER_SELLING", to: "HOLD" }),
    ];
    const rows = buildDecisionEventTimeline({ recentTransitions: transitions, excludeSymbols: new Set() });
    expect(rows).toHaveLength(1);
    expect(rows[0].transitionLabel).toBe("Consider selling → Hold");
    expect(rows[0].occurredAt).toBe("2026-08-14T18:50:00.000Z");
  });

  it("priorChangeCount honestly reflects how many earlier transitions were collapsed — real history is never silently deleted, only presented as one row", () => {
    const transitions = [
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T17:05:00.000Z" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:25:00.000Z" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:35:00.000Z" }),
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T18:50:00.000Z" }),
    ];
    const rows = buildDecisionEventTimeline({ recentTransitions: transitions, excludeSymbols: new Set() });
    expect(rows[0].priorChangeCount).toBe(3);
  });

  it("distinct symbols are never collapsed into each other — genuinely distinct events are all preserved (up to the cap)", () => {
    const transitions = [
      transition({ symbol: "ONDS", occurredAt: "2026-08-14T17:00:00.000Z" }),
      transition({ symbol: "TSLA", occurredAt: "2026-08-14T18:00:00.000Z" }),
      transition({ symbol: "AAPL", occurredAt: "2026-08-14T19:00:00.000Z" }),
    ];
    const rows = buildDecisionEventTimeline({ recentTransitions: transitions, excludeSymbols: new Set() });
    expect(rows.map((r) => r.symbol).sort()).toEqual(["AAPL", "ONDS", "TSLA"]);
    expect(rows.every((r) => r.priorChangeCount === 0)).toBe(true);
  });
});

describe("buildWatchSummary (Phase 19/20/46)", () => {
  it("reports truthful monitored/attention counts, never a raw scanned/active breakdown", () => {
    const today = composeDashboardToday({
      snapshots: [
        snapshot({ symbol: "TSLA", action: "CONSIDER_REDUCING", owned: true }),
        snapshot({ symbol: "NVDA", action: "CONSIDER_BUYING", owned: false }),
      ],
      recentTransitions: [],
    });
    const summary = buildWatchSummary({ monitoredCount: 18, today });
    expect(summary.monitoredCount).toBe(18);
    expect(summary.needsAttentionCount).toBe(2);
  });
});
