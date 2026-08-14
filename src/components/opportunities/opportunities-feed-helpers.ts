import type { OpportunityScope } from "@/features/opportunities/types";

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
