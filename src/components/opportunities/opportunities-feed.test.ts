import { describe, expect, it } from "vitest";
import { resolveOpportunitiesEmptyStateCopy } from "@/components/opportunities/opportunities-feed-helpers";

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
