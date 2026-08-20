import { describe, expect, it } from "vitest";
import {
  sortRadarCandidateItems,
  sortRadarOpportunityItems,
  sortRadarOwnedItems,
} from "@/features/radar-tracking/ordering";
import type {
  RadarCandidateItem,
  RadarOpportunityItem,
  RadarOwnedItem,
} from "@/features/radar-tracking/types";
import type { HumanActionPresentation } from "@/features/human-action-engine/presentation";

function buildPresentation(
  overrides: Partial<HumanActionPresentation> = {},
): HumanActionPresentation {
  return {
    action: "HOLD",
    label: "Hold",
    tone: "neutral",
    reason: "Reason",
    supportingReasons: [],
    cautionReasons: [],
    watchNext: [],
    whatWouldChange: [],
    confidenceLabel: "Moderate confidence",
    confidence: "MODERATE",
    confidencePercent: 50,
    urgency: "LOW",
    urgencyLabel: "Low urgency",
    ownershipContext: "owned",
    isCriticalOverride: false,
    decisionBasis: "MARKET_THESIS",
    decisionBasisLabel: "Market thesis",
    stabilityHeld: false,
    stabilityStatusLabel: null,
    ...overrides,
  };
}

function buildOwnedItem(overrides: Partial<RadarOwnedItem> = {}): RadarOwnedItem {
  return {
    symbol: "AAA",
    name: "AAA Inc.",
    action: "HOLD",
    presentation: null,
    position: { value: 100, weightPercent: 5, pnlValue: 0, pnlPercent: 0 },
    isConcentrated: false,
    lastTransition: null,
    lastEvaluatedAt: null,
    ...overrides,
  };
}

describe("sortRadarOwnedItems", () => {
  it("sorts newest transition first", () => {
    const older = buildOwnedItem({
      symbol: "OLD",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Consider reducing",
        explanation: "x",
        occurredAt: "2026-08-10T00:00:00.000Z",
        severity: "MEDIUM",
        toAction: "CONSIDER_REDUCING",
      },
    });
    const newer = buildOwnedItem({
      symbol: "NEW",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Consider selling",
        explanation: "x",
        occurredAt: "2026-08-19T00:00:00.000Z",
        severity: "MEDIUM",
        toAction: "CONSIDER_SELLING",
      },
    });

    const sorted = sortRadarOwnedItems([older, newer]);
    expect(sorted.map((i) => i.symbol)).toEqual(["NEW", "OLD"]);
  });

  it("within the same recency bucket, higher severity ranks first", () => {
    const sameTime = "2026-08-19T13:35:00.000Z";
    const low = buildOwnedItem({
      symbol: "LOW",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Wait",
        explanation: "x",
        occurredAt: sameTime,
        severity: "LOW",
        toAction: "WAIT",
      },
    });
    const critical = buildOwnedItem({
      symbol: "CRIT",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Consider selling",
        explanation: "x",
        occurredAt: sameTime,
        severity: "CRITICAL",
        toAction: "CONSIDER_SELLING",
      },
    });

    const sorted = sortRadarOwnedItems([low, critical]);
    expect(sorted.map((i) => i.symbol)).toEqual(["CRIT", "LOW"]);
  });

  it("an old CRITICAL item does not automatically outrank a very recent normal item", () => {
    const oldCritical = buildOwnedItem({
      symbol: "OLDCRIT",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Consider selling",
        explanation: "x",
        occurredAt: "2026-08-01T00:00:00.000Z",
        severity: "CRITICAL",
        toAction: "CONSIDER_SELLING",
      },
    });
    const recentNormal = buildOwnedItem({
      symbol: "RECENT",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Consider adding",
        explanation: "x",
        occurredAt: "2026-08-19T00:00:00.000Z",
        severity: "LOW",
        toAction: "CONSIDER_ADDING",
      },
    });

    const sorted = sortRadarOwnedItems([oldCritical, recentNormal]);
    expect(sorted.map((i) => i.symbol)).toEqual(["RECENT", "OLDCRIT"]);
  });

  it("items with no transition sort after items with one, tie-broken alphabetically", () => {
    const b = buildOwnedItem({ symbol: "BBB", action: "HOLD" });
    const a = buildOwnedItem({ symbol: "AAA", action: "HOLD" });
    const withTransition = buildOwnedItem({
      symbol: "ZZZ",
      lastTransition: {
        headline: "Decision changed",
        subheadline: "Hold → Wait",
        explanation: "x",
        occurredAt: "2026-08-01T00:00:00.000Z",
        severity: "LOW",
        toAction: "WAIT",
      },
    });

    const sorted = sortRadarOwnedItems([b, a, withTransition]);
    expect(sorted.map((i) => i.symbol)).toEqual(["ZZZ", "AAA", "BBB"]);
  });

  it("is stable and deterministic across repeated calls (no client-only randomness)", () => {
    const items = [buildOwnedItem({ symbol: "CCC" }), buildOwnedItem({ symbol: "AAA" })];
    const first = sortRadarOwnedItems(items).map((i) => i.symbol);
    const second = sortRadarOwnedItems(items).map((i) => i.symbol);
    expect(first).toEqual(second);
  });

  it("falls back to the current evaluation's urgency as importance when there's no transition", () => {
    const noTransitionNoUrgency = buildOwnedItem({
      symbol: "PLAIN",
      lastEvaluatedAt: "2026-08-19T00:00:00.000Z",
    });
    const noTransitionButUrgent = buildOwnedItem({
      symbol: "URGENT",
      lastEvaluatedAt: "2026-08-19T00:00:00.000Z",
      presentation: buildPresentation({ urgency: "CRITICAL" }),
    });

    const sorted = sortRadarOwnedItems([noTransitionNoUrgency, noTransitionButUrgent]);
    expect(sorted.map((i) => i.symbol)).toEqual(["URGENT", "PLAIN"]);
  });
});

describe("sortRadarOpportunityItems", () => {
  function buildOpportunity(overrides: Partial<RadarOpportunityItem> = {}): RadarOpportunityItem {
    return {
      symbol: "AAA",
      transition: {
        headline: "Decision changed",
        subheadline: "Wait → Consider buying",
        explanation: "x",
        occurredAt: "2026-08-19T00:00:00.000Z",
        severity: "MEDIUM",
        toAction: "CONSIDER_BUYING",
      },
      reason: "x",
      severity: "MEDIUM",
      whyImportantLabel: "A meaningful change.",
      recommendedAction: "CONSIDER_BUYING",
      recommendedAmount: null,
      presentation: null,
      ...overrides,
    };
  }

  it("newest opportunity first", () => {
    const older = buildOpportunity({
      symbol: "OLD",
      transition: {
        headline: "Decision changed",
        subheadline: "Wait → Consider buying",
        explanation: "x",
        occurredAt: "2026-08-10T00:00:00.000Z",
        severity: "MEDIUM",
        toAction: "CONSIDER_BUYING",
      },
    });
    const newer = buildOpportunity({ symbol: "NEW" });

    expect(sortRadarOpportunityItems([older, newer]).map((i) => i.symbol)).toEqual(["NEW", "OLD"]);
  });
});

describe("sortRadarCandidateItems", () => {
  function buildCandidate(overrides: Partial<RadarCandidateItem> = {}): RadarCandidateItem {
    return {
      symbol: "AAA",
      action: null,
      presentation: null,
      lastCheckedAt: null,
      ...overrides,
    };
  }

  it("most recently checked first; never-checked candidates sort last", () => {
    const checked = buildCandidate({ symbol: "CHK", lastCheckedAt: "2026-08-19T00:00:00.000Z" });
    const neverChecked = buildCandidate({ symbol: "NEV" });

    expect(sortRadarCandidateItems([neverChecked, checked]).map((i) => i.symbol)).toEqual([
      "CHK",
      "NEV",
    ]);
  });
});
