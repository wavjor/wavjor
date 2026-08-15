import { describe, expect, it } from "vitest";
import {
  classifyOpportunityGroup,
  collapseBySymbol,
  resolveOpportunitiesEmptyStateCopy,
} from "@/components/opportunities/opportunities-feed-helpers";
import type { OpportunityItem } from "@/features/opportunities/types";

/** Minimal fixture — only the fields `classifyOpportunityGroup`/`collapseBySymbol` actually read; not a full domain object. */
function item(overrides: {
  symbol?: string;
  radarSituationId?: string;
  humanAction?: { tone: "positive" | "negative" | "caution" | "neutral"; urgency: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" } | null;
  owned?: boolean;
  freshnessState?: "FRESH" | "AGING" | "STALE" | "VERY_STALE" | null;
  recentTransition?: boolean;
}): OpportunityItem {
  return {
    situation: { radarSituationId: overrides.radarSituationId ?? "sit-1" },
    globalRank: null,
    globalScore: null,
    personalRank: null,
    personalScore: null,
    tier: "PRIMARY",
    presentation: {
      symbol: overrides.symbol ?? "AAPL",
      humanAction: overrides.humanAction ?? null,
      personalRelevance: overrides.owned ? { relevanceClass: "DIRECTLY_AFFECTS_YOU" } : null,
      actionFreshness: overrides.freshnessState ? { state: overrides.freshnessState, ageHours: 1, label: "" } : null,
      lastEvaluatedAt: "2026-08-16T00:00:00.000Z",
      recentTransition: overrides.recentTransition ? {} : null,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

/**
 * Opportunities V2 — the Market Wide "zero results" empty-state fix.
 * `resolveOpportunitiesEmptyStateCopy` is the pure decision function behind
 * the JSX in `opportunities-feed.tsx`; see that file's own doc comment for
 * why MARKET_WIDE needs distinct copy from a generic filter-narrowing state.
 */
describe("resolveOpportunitiesEmptyStateCopy", () => {
  it("gives Market Wide its own honest copy when scope is the only active filter", () => {
    const result = resolveOpportunitiesEmptyStateCopy({
      scope: "MARKET_WIDE",
      isFiltered: true,
      isScopeOnlyFilter: true,
    });
    expect(result.message).toContain("Market Wide surfaces broad market situations");
    expect(result.showClearFilters).toBe(false);
  });

  it("falls back to the generic filter message when Market Wide is combined with another filter", () => {
    const result = resolveOpportunitiesEmptyStateCopy({
      scope: "MARKET_WIDE",
      isFiltered: true,
      isScopeOnlyFilter: false,
    });
    expect(result.message).toBe("No opportunities match these filters.");
    expect(result.showClearFilters).toBe(true);
  });

  it("uses the generic filter message for a scope with no dedicated copy (e.g. BROADER)", () => {
    const result = resolveOpportunitiesEmptyStateCopy({
      scope: "BROADER",
      isFiltered: true,
      isScopeOnlyFilter: true,
    });
    expect(result.message).toBe("No opportunities match these filters.");
    expect(result.showClearFilters).toBe(true);
  });

  it("uses the unfiltered scanning message when there is no active filter at all", () => {
    const result = resolveOpportunitiesEmptyStateCopy({
      scope: "ALL",
      isFiltered: false,
      isScopeOnlyFilter: false,
    });
    expect(result.message).toBe(
      "No setups currently meet Wavjor's attention threshold. Wavjor is continuing to scan.",
    );
    expect(result.showClearFilters).toBe(false);
  });
});

describe("classifyOpportunityGroup — Final Design Implementation Pass", () => {
  it("an owned position with a sell-family action needs attention", () => {
    expect(classifyOpportunityGroup(item({ owned: true, humanAction: { tone: "negative", urgency: "LOW" } }))).toBe(
      "NEEDS_ATTENTION",
    );
  });

  it("an UNOWNED sell-family/caution signal is only Watch, not Needs Attention (nothing of the user's own is at risk)", () => {
    expect(classifyOpportunityGroup(item({ owned: false, humanAction: { tone: "negative", urgency: "LOW" } }))).toBe(
      "WATCH",
    );
  });

  it("HIGH/CRITICAL urgency always needs attention, regardless of ownership", () => {
    expect(classifyOpportunityGroup(item({ owned: false, humanAction: { tone: "positive", urgency: "CRITICAL" } }))).toBe(
      "NEEDS_ATTENTION",
    );
  });

  it("a real recent action transition needs attention", () => {
    expect(
      classifyOpportunityGroup(item({ humanAction: { tone: "neutral", urgency: "LOW" }, recentTransition: true })),
    ).toBe("NEEDS_ATTENTION");
  });

  it("a stale decision on an OWNED position needs attention (it can no longer be trusted as current)", () => {
    expect(
      classifyOpportunityGroup(item({ owned: true, humanAction: { tone: "neutral", urgency: "LOW" }, freshnessState: "STALE" })),
    ).toBe("NEEDS_ATTENTION");
  });

  it("a stale decision on an UNOWNED asset is just Watch — nothing of the user's own needs a decision", () => {
    expect(
      classifyOpportunityGroup(item({ owned: false, humanAction: { tone: "neutral", urgency: "LOW" }, freshnessState: "STALE" })),
    ).toBe("WATCH");
  });

  it("a calm, fresh, unowned WAIT/HOLD signal is Watch", () => {
    expect(classifyOpportunityGroup(item({ humanAction: { tone: "neutral", urgency: "LOW" } }))).toBe("WATCH");
  });

  it("no Human Action computed at all is Other", () => {
    expect(classifyOpportunityGroup(item({ humanAction: null }))).toBe("OTHER");
  });
});

describe("collapseBySymbol — multiple signals per asset", () => {
  it("keeps the first (highest-ranked) occurrence as primary and counts the rest, never duplicating a row", () => {
    const items = [
      item({ symbol: "AAPL", radarSituationId: "r1" }),
      item({ symbol: "AAPL", radarSituationId: "r2" }),
      item({ symbol: "TSLA", radarSituationId: "r3" }),
      item({ symbol: "AAPL", radarSituationId: "r4" }),
    ];
    const collapsed = collapseBySymbol(items);
    expect(collapsed).toHaveLength(2);
    expect(collapsed[0].item.situation.radarSituationId).toBe("r1");
    expect(collapsed[0].extraSignalsCount).toBe(2);
    expect(collapsed[1].item.situation.radarSituationId).toBe("r3");
    expect(collapsed[1].extraSignalsCount).toBe(0);
  });

  it("preserves the server's own relative order", () => {
    const items = [item({ symbol: "MSFT" }), item({ symbol: "AAPL" }), item({ symbol: "GOOGL" })];
    const collapsed = collapseBySymbol(items);
    expect(collapsed.map((c) => c.item.presentation.symbol)).toEqual(["MSFT", "AAPL", "GOOGL"]);
  });
});
