import type {
  CanonicalEvidence,
  EvidenceInformationFamily,
  SemanticEvidenceCategory,
} from "@/features/master-brain/evidence/types";

/**
 * Master Brain — Evidence Independence foundation (§1.7).
 *
 * Deterministic mapping from the fine-grained `SemanticEvidenceCategory`
 * to its higher-level `EvidenceInformationFamily`. This is the
 * representation a future Setup Quality engine needs so it never has to
 * introduce another evidence taxonomy migration — it does not itself
 * decide how many independent families are "enough" (no scoring here).
 */
/**
 * `PORTFOLIO_PERSONAL` deliberately maps to `null` — it's evidence about
 * the user's own portfolio, not a market-information category the
 * evidence-independence rule (avoiding redundant TECHNICAL confirmations)
 * applies to at all. Never coerced into a market family it doesn't belong to.
 */
export const INFORMATION_FAMILY_BY_CATEGORY: Record<
  SemanticEvidenceCategory,
  EvidenceInformationFamily | null
> = {
  PRICE_MOMENTUM: "MOMENTUM",
  VOLUME_LIQUIDITY: "VOLUME_PARTICIPATION",
  VOLATILITY: "VOLATILITY",
  RELATIVE_STRENGTH: "RELATIVE_STRENGTH",
  SECTOR_PEER: "MARKET_SECTOR",
  FUNDAMENTAL: "FUNDAMENTALS",
  NEWS_CATALYST: "CATALYSTS",
  MACRO: "MARKET_SECTOR",
  MARKET_REGIME: "MARKET_SECTOR",
  HISTORICAL_BEHAVIOR: "PRICE_STRUCTURE",
  PORTFOLIO_PERSONAL: null,
};

export function informationFamilyFor(
  category: SemanticEvidenceCategory | null,
): EvidenceInformationFamily | null {
  return category ? INFORMATION_FAMILY_BY_CATEGORY[category] : null;
}

/**
 * The distinct information families represented across a set of evidence —
 * the building block a future independence-aware Setup Quality score would
 * use (e.g. "count distinct families among supporting evidence", never
 * "count supporting evidence items"). Deliberately returns the SET, not a
 * score — scoring policy is out of scope for this phase. Evidence with no
 * known semantic category (`informationFamily: null`) is excluded — it
 * cannot honestly count toward any family.
 */
export function distinctInformationFamilies(
  evidence: readonly CanonicalEvidence[],
): ReadonlySet<EvidenceInformationFamily> {
  return new Set(
    evidence
      .map((item) => item.informationFamily)
      .filter((family): family is EvidenceInformationFamily => family !== null),
  );
}
