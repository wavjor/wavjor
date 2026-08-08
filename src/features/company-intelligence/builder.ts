import type {
  CompanyFact,
  CompanyFactNumericType,
  CompanyFactTextType,
} from "@/features/company-intelligence/types";
import type { CompanyFundamentals } from "@/lib/market-data";

/**
 * Phase 5C Company Fact Builder — the ONE place `CompanyFact`s are
 * computed. Deterministic and provider-neutral: takes already-fetched
 * `CompanyFundamentals` (never calls FMP itself — see
 * `lib/market-data.ts`'s `getCompanyFundamentals()`/`getCachedCompanyFundamentals()`
 * for the one place that does), and returns a flat `CompanyFact[]` for
 * `fact-builder.ts` to fold into `IntelligenceFacts` additively.
 *
 * Only emits a fact for a field that actually has a real value — `null`/`0`
 * (this file's own "no real value" sentinels, matching
 * `CompanyFundamentals`'s own documented convention) never produce a
 * fabricated fact. No AI, no guessed values, no derived accounting metrics
 * beyond what the provider already supplies directly (`AI Never Calculates`
 * remains authoritative — this module only reshapes numbers FMP already
 * computed, e.g. it never derives its own margin from revenue/net income).
 *
 * Explicitly out of scope for this builder (no `CompanyFactType` exists for
 * these, and none should be added here): balance sheet, cash/debt beyond
 * `DEBT_TO_EQUITY`, earnings history/surprises, estimates, guidance,
 * analyst ratings/revisions, insider transactions, institutional ownership,
 * dividends, buybacks, splits, corporate actions — none of this data is
 * currently fetched anywhere in this app.
 */

function buildTextFact(
  factType: CompanyFactTextType,
  assetSymbol: string,
  value: string,
  observedAt: string,
): CompanyFact {
  return {
    id: buildFactId(factType, assetSymbol, observedAt),
    assetSymbol,
    factType,
    value,
    fiscalPeriodEnd: null,
    effectiveAt: observedAt,
    observedAt,
    isSimulated: false,
  };
}

function buildNumericFact(
  factType: CompanyFactNumericType,
  assetSymbol: string,
  value: number,
  observedAt: string,
): CompanyFact {
  return {
    id: buildFactId(factType, assetSymbol, observedAt),
    assetSymbol,
    factType,
    value,
    fiscalPeriodEnd: null,
    effectiveAt: observedAt,
    observedAt,
    isSimulated: false,
  };
}

/** Truncates to the calendar date only — mirrors `market-intelligence/builder.ts`'s own `observationDateKey()` exactly, the same identity-stability convention every fact family in this app now shares (Phase 5A section 16 / Phase 5B section 7's Unified Insight dedup prep). */
function buildFactId(factType: string, assetSymbol: string, observedAt: string): string {
  return ["company", factType.toLowerCase(), assetSymbol, observedAt.slice(0, 10)].join(":");
}

export type CompanyFactHoldingInput = {
  symbol: string;
  fundamentals: CompanyFundamentals;
};

export type BuildCompanyFactsInput = {
  /** Already-selected, already-fetched — this function performs no I/O and no eligibility/prioritization decisions of its own (that's `fact-builder.ts`'s job, matching Market Intelligence's own split of "orchestration fetches, builder normalizes"). */
  holdings: CompanyFactHoldingInput[];
  observedAt: string;
};

/**
 * Builds every V1 `CompanyFact` for the holdings it's given, once. Pure —
 * no I/O, so cost is whatever the caller already paid fetching
 * `CompanyFundamentals`; this function itself is free to call.
 */
export function buildCompanyFacts(input: BuildCompanyFactsInput): CompanyFact[] {
  const facts: CompanyFact[] = [];

  for (const { symbol, fundamentals: f } of input.holdings) {
    if (f.sector) facts.push(buildTextFact("SECTOR", symbol, f.sector, input.observedAt));
    if (f.industry) facts.push(buildTextFact("INDUSTRY", symbol, f.industry, input.observedAt));
    // `marketCap`'s own "0 = no real value" convention (see `CompanyFundamentals`'s
    // doc comment) — never emitted as a fabricated zero-dollar fact.
    if (f.marketCap > 0)
      facts.push(buildNumericFact("MARKET_CAP", symbol, f.marketCap, input.observedAt));

    if (f.financials) {
      const { revenue, grossProfit, operatingIncome, netIncome, ebitda, freeCashFlow } =
        f.financials;
      if (revenue !== null)
        facts.push(buildNumericFact("REVENUE", symbol, revenue, input.observedAt));
      if (grossProfit !== null) {
        facts.push(buildNumericFact("GROSS_PROFIT", symbol, grossProfit, input.observedAt));
      }
      if (operatingIncome !== null) {
        facts.push(buildNumericFact("OPERATING_INCOME", symbol, operatingIncome, input.observedAt));
      }
      if (netIncome !== null) {
        facts.push(buildNumericFact("NET_INCOME", symbol, netIncome, input.observedAt));
      }
      if (ebitda !== null) facts.push(buildNumericFact("EBITDA", symbol, ebitda, input.observedAt));
      if (freeCashFlow !== null) {
        facts.push(buildNumericFact("FREE_CASH_FLOW", symbol, freeCashFlow, input.observedAt));
      }
    }

    if (f.eps !== null) facts.push(buildNumericFact("EPS", symbol, f.eps, input.observedAt));
    if (f.grossMargin !== null) {
      facts.push(buildNumericFact("GROSS_MARGIN", symbol, f.grossMargin, input.observedAt));
    }
    if (f.operatingMargin !== null) {
      facts.push(buildNumericFact("OPERATING_MARGIN", symbol, f.operatingMargin, input.observedAt));
    }
    if (f.profitMargin !== null) {
      facts.push(buildNumericFact("PROFIT_MARGIN", symbol, f.profitMargin, input.observedAt));
    }
    if (f.roe !== null) facts.push(buildNumericFact("ROE", symbol, f.roe, input.observedAt));
    if (f.roa !== null) facts.push(buildNumericFact("ROA", symbol, f.roa, input.observedAt));
    if (f.debtToEquity !== null) {
      facts.push(buildNumericFact("DEBT_TO_EQUITY", symbol, f.debtToEquity, input.observedAt));
    }
    if (f.currentRatio !== null) {
      facts.push(buildNumericFact("CURRENT_RATIO", symbol, f.currentRatio, input.observedAt));
    }
    if (f.peRatio !== null) facts.push(buildNumericFact("PE", symbol, f.peRatio, input.observedAt));
    if (f.pbRatio !== null) facts.push(buildNumericFact("PB", symbol, f.pbRatio, input.observedAt));
    if (f.revenueGrowth !== null) {
      facts.push(buildNumericFact("REVENUE_GROWTH", symbol, f.revenueGrowth, input.observedAt));
    }
  }

  return facts;
}
