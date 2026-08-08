import type { CompanyFact, CompanyFactType } from "@/features/company-intelligence/types";

export * from "@/features/company-intelligence/types";
export * from "@/features/company-intelligence/builder";

/**
 * The one lookup consumers (evaluators) should use instead of scanning
 * `IntelligenceFacts.companyFacts` by hand — mirrors
 * `market-intelligence`'s own `findMarketFact()` exactly. Returns the first
 * match; `builder.ts` never emits more than one fact per (assetSymbol,
 * factType) per request, so "first" and "only" are equivalent in practice.
 */
export function findCompanyFact(
  facts: CompanyFact[],
  assetSymbol: string,
  factType: CompanyFactType,
): CompanyFact | null {
  return (
    facts.find((fact) => fact.assetSymbol === assetSymbol && fact.factType === factType) ?? null
  );
}
