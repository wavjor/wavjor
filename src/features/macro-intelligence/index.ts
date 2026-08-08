import type { MacroFact, MacroFactType } from "@/features/macro-intelligence/types";

export * from "@/features/macro-intelligence/types";
export * from "@/features/macro-intelligence/catalog";
export * from "@/features/macro-intelligence/metrics";
export * from "@/features/macro-intelligence/builder";

/**
 * The one lookup consumers (evaluators, later phases) should use instead of
 * scanning `IntelligenceFacts.macroFacts` by hand — mirrors
 * `findMarketFact()`/`findCompanyFact()` exactly. Macro facts are
 * economy-wide, not per-asset, so the lookup key is `factType` alone.
 * Returns the first match; `builder.ts` never emits more than one fact per
 * `factType` per request, so "first" and "only" are equivalent in practice.
 */
export function findMacroFact(facts: MacroFact[], factType: MacroFactType): MacroFact | null {
  return facts.find((fact) => fact.factType === factType) ?? null;
}
