import type {
  MarketFact,
  MarketFactType,
  MarketFactWindow,
} from "@/features/market-intelligence/types";

export * from "@/features/market-intelligence/types";
export * from "@/features/market-intelligence/metrics";
export * from "@/features/market-intelligence/builder";

/**
 * The one lookup consumers (evaluators) should use instead of scanning
 * `IntelligenceFacts.marketFacts` by hand — keeps the (assetSymbol,
 * factType, window) identity convention in exactly one place. Returns the
 * first match; `builder.ts` never emits more than one fact per that same
 * triple per request, so "first" and "only" are equivalent in practice.
 */
export function findMarketFact(
  facts: MarketFact[],
  assetSymbol: string,
  factType: MarketFactType,
  window: MarketFactWindow | null = null,
): MarketFact | null {
  return (
    facts.find(
      (fact) =>
        fact.assetSymbol === assetSymbol && fact.factType === factType && fact.window === window,
    ) ?? null
  );
}
