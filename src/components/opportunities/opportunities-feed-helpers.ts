import type { OpportunityItem, OpportunityScope } from "@/features/opportunities/types";

/**
 * Final Design Implementation Pass — "NEEDS ATTENTION / WATCH / OTHER,"
 * derived dynamically from already-computed fields (action severity/tone,
 * urgency, freshness, owned-position relevance) — never a new ranking
 * engine, never a change to `service.ts`'s own server-side ordering. Pure
 * presentation-layer grouping over the same ranked list the server already
 * returned.
 */
export type OpportunityGroup = "NEEDS_ATTENTION" | "WATCH" | "OTHER";

export function isOwned(item: OpportunityItem): boolean {
  return item.presentation.personalRelevance?.relevanceClass === "DIRECTLY_AFFECTS_YOU";
}

export function classifyOpportunityGroup(item: OpportunityItem): OpportunityGroup {
  const action = item.presentation.humanAction;
  const freshness = item.presentation.actionFreshness;
  const owned = isOwned(item);

  if (action) {
    // An owned position with a caution/sell-family action, or anything
    // HIGH/CRITICAL urgency, or a real recent action change, needs a look.
    if (owned && (action.tone === "negative" || action.tone === "caution")) return "NEEDS_ATTENTION";
    if (action.urgency === "HIGH" || action.urgency === "CRITICAL") return "NEEDS_ATTENTION";
    if (item.presentation.recentTransition) return "NEEDS_ATTENTION";
    if (owned && freshness && (freshness.state === "STALE" || freshness.state === "VERY_STALE")) {
      return "NEEDS_ATTENTION";
    }
    return "WATCH";
  }

  // No Human Action computed at all (e.g. a market-wide/early technical-only
  // situation) — genuinely nothing actionable to watch for yet.
  return "OTHER";
}

/** Groups an already-ranked list into 3 buckets, preserving the server's own relative order within each. */
export function groupOpportunities(items: OpportunityItem[]): Record<OpportunityGroup, OpportunityItem[]> {
  const groups: Record<OpportunityGroup, OpportunityItem[]> = { NEEDS_ATTENTION: [], WATCH: [], OTHER: [] };
  for (const item of items) {
    groups[classifyOpportunityGroup(item)].push(item);
  }
  return groups;
}

/**
 * Multiple-signals-per-symbol collapsing — the first (highest-ranked)
 * occurrence of a symbol becomes the primary row; every later occurrence of
 * the SAME symbol is counted, never duplicated as its own row.
 */
export function collapseBySymbol(items: OpportunityItem[]): { item: OpportunityItem; extraSignalsCount: number }[] {
  const bySymbol = new Map<string, { item: OpportunityItem; extraSignalsCount: number }>();
  const order: string[] = [];
  for (const item of items) {
    const key = item.presentation.symbol ?? item.situation.radarSituationId;
    const existing = bySymbol.get(key);
    if (existing) {
      existing.extraSignalsCount += 1;
    } else {
      bySymbol.set(key, { item, extraSignalsCount: 0 });
      order.push(key);
    }
  }
  return order.map((key) => bySymbol.get(key)!);
}

/**
 * Final Design Implementation Pass — the compact quick-filter bar's own
 * client-side state. Deliberately over already-fetched `items` (never a new
 * server query/filter contract — the server's scope/sort/thesis/action/
 * risk/quality query params in `features/opportunities/url-params.ts` and
 * `service.ts` are untouched) and deliberately restricted to fields already
 * present on `RadarIntelligencePresentation`: `humanAction.tone` (the same
 * 4-bucket family `ActionBadge` renders), `personalRelevance.relevanceClass`
 * (owned), `actionFreshness.state` (freshness), and `symbol` (search).
 */
export type QuickActionFilter = "ANY" | "BUY" | "SELL" | "WAIT" | "HOLD";
export type QuickOwnedFilter = "ANY" | "OWNED";
export type QuickFreshnessFilter = "ANY" | "FRESH" | "AGING_OR_OLDER";

export type QuickFilters = {
  search: string;
  action: QuickActionFilter;
  owned: QuickOwnedFilter;
  freshness: QuickFreshnessFilter;
};

export const DEFAULT_QUICK_FILTERS: QuickFilters = {
  search: "",
  action: "ANY",
  owned: "ANY",
  freshness: "ANY",
};

const TONE_TO_ACTION_FILTER: Record<string, QuickActionFilter> = {
  positive: "BUY",
  negative: "SELL",
  caution: "WAIT",
  neutral: "HOLD",
};

export function hasActiveQuickFilter(filters: QuickFilters): boolean {
  return (
    filters.search.trim() !== "" ||
    filters.action !== "ANY" ||
    filters.owned !== "ANY" ||
    filters.freshness !== "ANY"
  );
}

export function filterOpportunities(items: OpportunityItem[], filters: QuickFilters): OpportunityItem[] {
  const search = filters.search.trim().toUpperCase();
  return items.filter((item) => {
    if (search && !(item.presentation.symbol ?? "").toUpperCase().includes(search)) return false;
    if (filters.owned === "OWNED" && !isOwned(item)) return false;

    if (filters.action !== "ANY") {
      const tone = item.presentation.humanAction?.tone;
      if (!tone || TONE_TO_ACTION_FILTER[tone] !== filters.action) return false;
    }

    if (filters.freshness !== "ANY") {
      const state = item.presentation.actionFreshness?.state;
      if (filters.freshness === "FRESH" && state !== "FRESH") return false;
      if (
        filters.freshness === "AGING_OR_OLDER" &&
        !(state === "AGING" || state === "STALE" || state === "VERY_STALE")
      ) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Opportunities V2 — `scope` alone (no thesis/action/risk/quality filter)
 * gets its own honest empty-state copy rather than being folded into the
 * generic "these filters are too narrow" message. This matters most for
 * `MARKET_WIDE`: by construction (see `personal-relevance/classifier.ts`'s
 * `resolveRelevanceClass` and `discovery-bridge/eligibility.ts`'s own doc
 * comment — a non-qualifying candidate is never bridged into Radar for
 * anyone), that scope is usually sparse or empty even with zero other
 * filters applied. Telling a user "clear filters" when scope is the only
 * filter and clearing it just leaves Market Wide would be actively
 * misleading, since it implies a narrower combination is at fault.
 */
const SCOPE_ONLY_EMPTY_COPY: Partial<Record<OpportunityScope, string>> = {
  MARKET_WIDE:
    "Market Wide surfaces broad market situations that aren't tied to a specific setup or your portfolio. There's nothing here that clears Wavjor's evidence bar right now — this section is often quiet. Try Broader Opportunities for specific unowned setups.",
};

export function resolveOpportunitiesEmptyStateCopy(params: {
  scope: OpportunityScope;
  isFiltered: boolean;
  isScopeOnlyFilter: boolean;
}): { message: string; showClearFilters: boolean } {
  const scopeOnlyCopy = params.isScopeOnlyFilter ? SCOPE_ONLY_EMPTY_COPY[params.scope] : undefined;
  if (scopeOnlyCopy) return { message: scopeOnlyCopy, showClearFilters: false };
  if (params.isFiltered) {
    return { message: "No opportunities match these filters.", showClearFilters: true };
  }
  return {
    message: "No setups currently meet Wavjor's attention threshold. Wavjor is continuing to scan.",
    showClearFilters: false,
  };
}
