import { describe, expect, it } from "vitest";
import {
  buildRadarCandidateItems,
  buildRadarOpportunityItems,
  buildRadarOwnedItems,
} from "@/features/radar-tracking/composer";
import {
  buildDecisionSnapshotFixture,
  FIXTURE_USER_ID,
} from "@/features/decision-tracking/test-fixtures";
import type { DecisionTransition } from "@/features/decision-tracking/types";
import type { HoldingsPreviewRow } from "@/features/portfolio-intelligence/v2-types";

function buildHoldingsRow(overrides: Partial<HoldingsPreviewRow> = {}): HoldingsPreviewRow {
  return {
    symbol: "AAPL",
    name: "Apple Inc.",
    action: "HOLD",
    decisionBasis: "MARKET_THESIS",
    value: 4200,
    weightPercent: 15,
    pnlValue: 300,
    pnlPercent: 7.9,
    isConcentrated: false,
    healthLabel: "Healthy",
    healthTone: "positive",
    ...overrides,
  };
}

function buildTransition(overrides: Partial<DecisionTransition> = {}): DecisionTransition {
  return {
    userId: FIXTURE_USER_ID,
    symbol: "NVDA",
    eventId: `${FIXTURE_USER_ID}:NVDA:t:2`,
    from: "WAIT",
    to: "CONSIDER_BUYING",
    changed: true,
    material: true,
    severity: "MEDIUM",
    reasonCodes: ["EVIDENCE_AGREEMENT_IMPROVED"],
    explanation: "Evidence agreement improved enough to justify a first position.",
    occurredAt: "2026-08-19T11:05:00.000Z",
    previousObservedAt: "2026-08-18T11:05:00.000Z",
    thesisHealthDelta: 8,
    pnlContext: null,
    criticalOverride: false,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
    ...overrides,
  };
}

describe("buildRadarOwnedItems", () => {
  it("maps a holdings row + snapshot + transition into a full owned item", () => {
    const snapshot = buildDecisionSnapshotFixture({ symbol: "AAPL", action: "HOLD", owned: true });
    const transition = buildTransition({ symbol: "AAPL", from: "CONSIDER_ADDING", to: "HOLD" });

    const [item] = buildRadarOwnedItems({
      holdingsRows: [buildHoldingsRow({ symbol: "AAPL" })],
      snapshots: [snapshot],
      recentTransitions: [transition],
    });

    expect(item.symbol).toBe("AAPL");
    expect(item.action).toBe("HOLD");
    expect(item.presentation).not.toBeNull();
    expect(item.position).toEqual({
      value: 4200,
      weightPercent: 15,
      pnlValue: 300,
      pnlPercent: 7.9,
    });
    expect(item.lastTransition?.subheadline).toBe("Consider adding → Hold");
  });

  it("degrades honestly when no snapshot/transition exists yet — never a fabricated presentation", () => {
    const [item] = buildRadarOwnedItems({
      holdingsRows: [buildHoldingsRow({ symbol: "TSLA", action: null })],
      snapshots: [],
      recentTransitions: [],
    });

    expect(item.presentation).toBeNull();
    expect(item.lastTransition).toBeNull();
  });

  it("picks the MOST RECENT transition when more than one exists for the same symbol", () => {
    const older = buildTransition({
      symbol: "AAPL",
      occurredAt: "2026-08-10T00:00:00.000Z",
      to: "HOLD",
    });
    const newer = buildTransition({
      symbol: "AAPL",
      occurredAt: "2026-08-19T00:00:00.000Z",
      to: "CONSIDER_REDUCING",
    });

    const [item] = buildRadarOwnedItems({
      holdingsRows: [buildHoldingsRow({ symbol: "AAPL" })],
      snapshots: [],
      recentTransitions: [older, newer],
    });

    expect(item.lastTransition?.toAction).toBe("CONSIDER_REDUCING");
  });
});

describe("buildRadarOpportunityItems", () => {
  it("includes a material transition for an unowned symbol", () => {
    const transition = buildTransition({ symbol: "NVDA" });

    const items = buildRadarOpportunityItems({
      recentTransitions: [transition],
      ownedSymbols: new Set(["AAPL"]),
    });

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      symbol: "NVDA",
      reason: transition.explanation,
      severity: "MEDIUM",
      recommendedAction: "CONSIDER_BUYING",
      recommendedAmount: null,
    });
    expect(items[0].whyImportantLabel).toMatch(/meaningful/i);
  });

  it("never includes an owned symbol — no duplication with buildRadarOwnedItems", () => {
    const transition = buildTransition({ symbol: "AAPL" });

    const items = buildRadarOpportunityItems({
      recentTransitions: [transition],
      ownedSymbols: new Set(["AAPL"]),
    });

    expect(items).toHaveLength(0);
  });

  it("derives whyImportantLabel purely from severity, one label per severity tier", () => {
    const critical = buildRadarOpportunityItems({
      recentTransitions: [buildTransition({ symbol: "X", severity: "CRITICAL" })],
      ownedSymbols: new Set(),
    });

    expect(critical[0].whyImportantLabel).toMatch(/critical/i);
  });
});

describe("buildRadarCandidateItems", () => {
  it("includes a watchlist symbol not owned, with its snapshot state", () => {
    const snapshot = buildDecisionSnapshotFixture({ symbol: "META", action: "WAIT", owned: false });

    const [item] = buildRadarCandidateItems({
      watchlistSymbols: ["META"],
      ownedSymbols: new Set(["AAPL"]),
      snapshots: [snapshot],
    });

    expect(item.symbol).toBe("META");
    expect(item.action).toBe("WAIT");
    expect(item.presentation).not.toBeNull();
    expect(item.lastCheckedAt).toBe(snapshot.observedAt);
  });

  it("excludes a watchlist symbol that is now owned (Global Position Transition Rule's read side)", () => {
    const items = buildRadarCandidateItems({
      watchlistSymbols: ["AAPL"],
      ownedSymbols: new Set(["AAPL"]),
      snapshots: [],
    });

    expect(items).toHaveLength(0);
  });

  it("never evaluated yet -> null action/presentation, not a fabricated WAIT", () => {
    const [item] = buildRadarCandidateItems({
      watchlistSymbols: ["ZZZZ"],
      ownedSymbols: new Set(),
      snapshots: [],
    });

    expect(item.action).toBeNull();
    expect(item.presentation).toBeNull();
    expect(item.lastCheckedAt).toBeNull();
  });
});
