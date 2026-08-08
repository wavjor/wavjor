import type { CompanyFactType } from "@/features/company-intelligence/types";
import type { FinancialEventType } from "@/features/event-intelligence/types";
import type { MacroFactType } from "@/features/macro-intelligence/types";
import type { SectorMoveClassification } from "@/features/sector-intelligence/types";
import type { FusedSituationScope } from "@/features/intelligence-fusion/types";

/**
 * Phase 5H — Fusion's fixed policy tables. Every table here is an explicit,
 * bounded, inspectable rule — never an LLM selection, never a similarity
 * heuristic.
 */

/**
 * Fusion Rule #4 — scope is SOURCED from 5F's deterministic classification,
 * mapped 1:1, never recomputed. 5F's `metrics.ts` remains the single owner
 * of the market-vs-sector-vs-company thresholds.
 */
export function scopeFromMoveClassification(
  classification: SectorMoveClassification,
): FusedSituationScope {
  switch (classification) {
    case "COMPANY_SPECIFIC":
      return "COMPANY_SPECIFIC";
    case "SECTOR_ALIGNED":
      return "SECTOR_LEVEL";
    case "MARKET_ALIGNED":
      return "MARKET_LEVEL";
    case "MIXED":
      return "MIXED";
    default:
      return "UNKNOWN";
  }
}

/**
 * Fusion Rule #7 — which CompanyFact types are actually RELEVANT to which
 * event situations. An event type absent here attaches no fundamentals at
 * all; a plain price move never attaches any (there is deliberately no
 * ASSET_MOVE entry anywhere). Never "all fundamentals on every situation".
 */
export const RELEVANT_COMPANY_FACTS_BY_EVENT_TYPE: Partial<
  Record<FinancialEventType, CompanyFactType[]>
> = {
  EARNINGS: ["REVENUE_GROWTH", "GROSS_MARGIN", "OPERATING_MARGIN", "PROFIT_MARGIN"],
  GUIDANCE: ["REVENUE_GROWTH", "OPERATING_MARGIN", "PE"],
  DIVIDEND: ["FREE_CASH_FLOW", "PROFIT_MARGIN"],
  BUYBACK: ["FREE_CASH_FLOW", "PE"],
};

/**
 * Fusion Rule #6 — macro attaches ONLY to MARKET_MOVE situations (and each
 * shifted macro fact anchors its own MACRO_SHIFT situation). This fixed
 * priority order decides WHICH macro facts win the bounded slots when more
 * qualify than `MAX_MACRO_CONTEXT_FACTS` — policy-rate/inflation/curve
 * first, commodity proxies last. Deterministic, never recency/insertion
 * order.
 */
export const MACRO_CONTEXT_PRIORITY: MacroFactType[] = [
  "FED_FUNDS_RATE",
  "CPI_YOY",
  "CORE_CPI_YOY",
  "YIELD_CURVE_SPREAD_10Y_2Y",
  "PCE_YOY",
  "CORE_PCE_YOY",
  "UNEMPLOYMENT_RATE",
  "NONFARM_PAYROLLS",
  "REAL_GDP",
  "TREASURY_YIELD_10Y",
  "TREASURY_YIELD_2Y",
  "GOLD_PROXY",
  "OIL_PROXY",
];
