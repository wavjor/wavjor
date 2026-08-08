import type { SectorFact, SectorFactType } from "@/features/sector-intelligence/types";

export * from "@/features/sector-intelligence/types";
export * from "@/features/sector-intelligence/catalog";
export * from "@/features/sector-intelligence/metrics";
export * from "@/features/sector-intelligence/builder";

/**
 * The one lookup consumers (evaluators, later phases) should use instead of
 * scanning `IntelligenceFacts.sectorFacts` by hand — mirrors
 * `findMarketFact()`/`findCompanyFact()`/`findMacroFact()` exactly.
 * `assetSymbol: null` finds a sector-wide fact
 * (`SECTOR_BENCHMARK_RETURN`/`SECTOR_VS_MARKET_RETURN`); a real symbol
 * finds a per-holding fact (`SECTOR_RELATIVE_RETURN`/`MOVE_CLASSIFICATION`).
 * Returns the first match; `builder.ts` never emits more than one fact per
 * `(factType, sector, assetSymbol, window)` per request, so "first" and
 * "only" are equivalent in practice.
 */
export function findSectorFact(
  facts: SectorFact[],
  factType: SectorFactType,
  sector: string,
  assetSymbol: string | null,
  window: SectorFact["window"] = null,
): SectorFact | null {
  return (
    facts.find(
      (fact) =>
        fact.factType === factType &&
        fact.sector === sector &&
        fact.assetSymbol === assetSymbol &&
        fact.window === window,
    ) ?? null
  );
}
