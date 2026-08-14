import type { CompanyFact, CompanyFactType } from "@/features/company-intelligence/types";
import { deriveFreshness } from "@/features/evidence-engine/decay-policy";
import { deriveReliability } from "@/features/evidence-engine/reliability";
import { strengthFromScore } from "@/features/evidence-engine/strength";
import type { EvidenceDirection, EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 15 — `FUNDAMENTAL` evidence, built from
 * `CompanyFact` (`company-intelligence/`, already real FMP-sourced data —
 * see the audit). OPTIONAL adapter: `CompanyFact[]` doesn't currently reach
 * the Radar/Cause-Attribution pipeline (only Intelligence Fusion consumes
 * it today), so a caller that hasn't fetched company fundamentals for this
 * symbol simply omits this input — the collector then honestly reports
 * `FUNDAMENTAL` as `UNAVAILABLE` (Phase 35's "missing data is not negative
 * evidence") rather than fabricating anything.
 *
 * Deliberately conservative on direction (Phase 15's "should not be forced
 * into short-term setups if irrelevant"): only revenue growth and profit
 * margin get a directional read (a clearly-signed growth/quality metric);
 * every other fact type (sector/industry/market cap/valuation ratios/
 * balance-sheet ratios) is `NEUTRAL` context — real, useful, but never an
 * invented bullish/bearish judgment on a number this engine has no
 * deterministic rule for interpreting directionally.
 */

const DIRECTIONAL_FACT_TYPES = new Set<CompanyFactType>(["REVENUE_GROWTH", "PROFIT_MARGIN"]);

const FACT_TITLE: Record<CompanyFactType, string> = {
  SECTOR: "Sector",
  INDUSTRY: "Industry",
  MARKET_CAP: "Market cap",
  REVENUE: "Revenue",
  GROSS_PROFIT: "Gross profit",
  OPERATING_INCOME: "Operating income",
  NET_INCOME: "Net income",
  EBITDA: "EBITDA",
  EPS: "Earnings per share",
  GROSS_MARGIN: "Gross margin",
  OPERATING_MARGIN: "Operating margin",
  PROFIT_MARGIN: "Profit margin",
  FREE_CASH_FLOW: "Free cash flow",
  ROE: "Return on equity",
  ROA: "Return on assets",
  DEBT_TO_EQUITY: "Debt to equity",
  CURRENT_RATIO: "Current ratio",
  PE: "P/E ratio",
  PB: "P/B ratio",
  REVENUE_GROWTH: "Revenue growth",
};

function buildSummary(fact: CompanyFact): string {
  if (typeof fact.value === "string") return `${FACT_TITLE[fact.factType]}: ${fact.value}.`;
  if (fact.factType === "REVENUE_GROWTH" || fact.factType === "PROFIT_MARGIN") {
    return `${FACT_TITLE[fact.factType]} is ${fact.value > 0 ? "+" : ""}${fact.value.toFixed(1)}%.`;
  }
  return `${FACT_TITLE[fact.factType]}: ${fact.value}.`;
}

export function fromCompanyFacts(facts: CompanyFact[], now: string): EvidenceItem[] {
  return facts.map((fact) => {
    const direction: EvidenceDirection = DIRECTIONAL_FACT_TYPES.has(fact.factType)
      ? typeof fact.value === "number"
        ? fact.value > 0
          ? "SUPPORTIVE"
          : fact.value < 0
            ? "CONTRADICTORY"
            : "NEUTRAL"
        : "UNKNOWN"
      : "NEUTRAL";

    const strengthScore =
      DIRECTIONAL_FACT_TYPES.has(fact.factType) && typeof fact.value === "number"
        ? Math.min(100, Math.abs(fact.value) * 5) // a modest, bounded read — never an overconfident claim from one ratio
        : 30; // context-only facts carry low standalone strength

    return {
      id: `evidence:FUNDAMENTAL:${fact.factType.toLowerCase()}:${fact.assetSymbol}`,
      family: "FUNDAMENTAL",
      kind: fact.factType.toLowerCase(),
      scope: "ASSET",
      assetSymbol: fact.assetSymbol,
      direction,
      strength: strengthFromScore(strengthScore),
      reliability: deriveReliability("COMPANY_PRIMARY", fact.isSimulated ? "FALLBACK" : "LIVE"),
      freshness: deriveFreshness({ family: "FUNDAMENTAL", observedAt: fact.observedAt, now }),
      observedAt: fact.observedAt,
      source: { type: "COMPANY_PRIMARY", name: "FMP company fundamentals", refId: fact.id, url: null },
      provenance: fact.isSimulated ? "FALLBACK" : "LIVE",
      isSimulated: fact.isSimulated,
      title: FACT_TITLE[fact.factType],
      summary: buildSummary(fact),
      rawMetric: fact.value,
      normalizedValue: null,
      timeframe: null,
      expiresAt: null,
      metadata: {},
    };
  });
}
