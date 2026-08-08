import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";

/**
 * Phase 5F — the minimum provider-neutral `SectorFact` contract, sibling to
 * `MarketFact` (5B), `CompanyFact` (5C), `FinancialEvent` (5D), `MacroFact`
 * (5E): same provenance-envelope discipline, its own bounded family.
 * Reuses `SourceProvenanceStatus`, the `isSimulated` vocabulary, and
 * `MarketFactWindow` directly — no duplicate identity/window/provenance
 * scheme invented for this phase.
 *
 * `sector`/`industry` here are always REAL values traced back to a
 * `CompanyFact` `SECTOR`/`INDUSTRY` fact (5C) — never `AssetCategory`. A
 * symbol with no real `CompanyFact` `SECTOR` this run simply has no
 * `SectorFact`s at all; nothing here ever substitutes `AssetCategory` (or
 * any other proxy) as a stand-in sector.
 */

/**
 * Bounded V1 set. `SECTOR_BENCHMARK_RETURN`/`SECTOR_VS_MARKET_RETURN` are
 * sector-wide (economy-wide-per-sector, `assetSymbol: null`) — computed
 * once per unique sector, shared by every holding in it.
 * `SECTOR_RELATIVE_RETURN`/`MOVE_CLASSIFICATION` are per-holding
 * (`assetSymbol` set).
 */
export type SectorFactType =
  | "SECTOR_BENCHMARK_RETURN"
  | "SECTOR_VS_MARKET_RETURN"
  | "SECTOR_RELATIVE_RETURN"
  | "MOVE_CLASSIFICATION";

/** `MOVE_CLASSIFICATION` is the only categorical (string-valued) fact type; every other `SectorFactType` is numeric — the same discriminated-union discipline `CompanyFactTextType`/`CompanyFactNumericType` already established for this codebase's fact families, reapplied here instead of a loose `valueType` tag. */
export type SectorFactClassificationType = "MOVE_CLASSIFICATION";
export type SectorFactNumericType = Exclude<SectorFactType, SectorFactClassificationType>;

/**
 * Deliberately conservative and NEVER causal — describes what the numbers
 * show (did the asset move with its sector, with the market, on its own,
 * or ambiguously), never WHY (that's `FinancialEvent`/Research/5H Fusion's
 * job, not this one's). `UNKNOWN` covers both "insufficient real data" and
 * "the asset's own move wasn't material enough to attribute at all" — see
 * `metrics.ts`'s `classifySectorMove` for the exact, tested thresholds.
 */
export type SectorMoveClassification =
  "COMPANY_SPECIFIC" | "SECTOR_ALIGNED" | "MARKET_ALIGNED" | "MIXED" | "UNKNOWN";

type SectorFactCommon = {
  /** Deterministic and stable — same `(factType, sector, assetSymbol, window, period)` always produces the same id, the identity a future Unified Insight/5H phase can dedupe on. */
  id: string;
  /** The real `CompanyFact` `SECTOR` value this fact concerns — always company-truth, never `AssetCategory`. */
  sector: string;
  /** The real `CompanyFact` `INDUSTRY` value for the (single) holding a per-holding fact concerns, when known. Always `null` on a sector-wide fact (`SECTOR_BENCHMARK_RETURN`/`SECTOR_VS_MARKET_RETURN`) — industry is a per-company attribute, not a per-sector one. */
  industry: string | null;
  /** Set only on a per-holding fact (`SECTOR_RELATIVE_RETURN`/`MOVE_CLASSIFICATION`); `null` on a sector-wide fact. */
  assetSymbol: string | null;
  /**
   * Every one of THIS user's real portfolio symbols in `sector` this run —
   * pure relevance metadata, derived from (never influencing) the value
   * below. Deliberately never changes what the fact IS: two users with
   * different portfolios in the same real sector see the identical
   * `value`/`classification` for that sector, only a different
   * `affectedAssets` list. See `builder.ts`'s own doc comment
   * ("personalization changes relevance, never truth").
   */
  affectedAssets: string[];
  window: MarketFactWindow | null;
  /** The sector ETF ticker (e.g. `"XLK"`) for a sector/asset-vs-sector fact, or the market benchmark symbol (`"SPX"`) for a sector-vs-market fact — `null` only when a fact type has no single "other side" (none in V1; kept nullable for contract parity with `MarketFact.benchmarkSymbol`). */
  benchmarkSymbol: string | null;
  /** Reserved for a future REINFORCE-style update, exactly like `MarketFact.previousValue` — always `null` in V1; no SectorFact type currently tracks a prior release. */
  previousValue: number | null;
  observedAt: string;
  /** `"Sector ETF (SPDR Select Sector)"` for every V1 fact — see `catalog.ts`. */
  sourceFamily: string;
  /**
   * Reuses the Research Engine's provenance vocabulary. Always `LIVE` in
   * V1: every price series a `SectorFact` is built from
   * (`getHistoricalPricesForSymbol()`/`getHistoricalPricesForIndex()`) has
   * NO simulated-fallback path at all — same real-or-empty contract
   * `market-intelligence/builder.ts`'s own doc comment already establishes
   * for holdings' `historicalPrices`. Either real history existed for
   * every contributing series and this fact was built from it, or it
   * didn't and no fact exists — never a blended real/simulated value.
   * Kept as a field for provenance-envelope parity with every other fact
   * family, not because V1 can currently produce anything but `LIVE`.
   */
  provenance: SourceProvenanceStatus;
  /** Reuses `MarketFact.isSimulated`'s exact vocabulary. Always `false` in V1 for the same reason `provenance` is always `LIVE` — see above. */
  isSimulated: boolean;
};

export type SectorFact =
  | (SectorFactCommon & { factType: SectorFactNumericType; value: number })
  | (SectorFactCommon & {
      factType: SectorFactClassificationType;
      value: SectorMoveClassification;
      /** Which deterministic rule(s) produced this classification — inspectable, never opaque. Mirrors `FinancialEvent.classificationRuleIds`/`materialityReasons`'s own audit-trail convention. */
      classificationReasons: string[];
    });
