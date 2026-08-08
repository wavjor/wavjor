/**
 * Phase 5C — the minimum provider-neutral `CompanyFact` contract, sibling
 * to `features/market-intelligence/types.ts`'s `MarketFact` (same
 * provenance-envelope spirit, deliberately its own separate family rather
 * than folded into one giant object — company/profile facts have a
 * genuinely different shape than price/technical facts, e.g. SECTOR/INDUSTRY
 * are text, not numbers). Raw FMP response fields stop at
 * `lib/market-data.ts`'s `getCompanyFundamentals()` — nothing here ever
 * sees a raw provider payload.
 *
 * Only `factType`s backed by data this app ALREADY fetches are included —
 * no placeholder types for balance sheet, earnings, estimates, analyst
 * data, ownership, dividends, etc. (all explicitly out of Phase 5C scope;
 * see `builder.ts`'s own doc comment).
 */
export type CompanyFactType =
  // Profile
  | "SECTOR"
  | "INDUSTRY"
  | "MARKET_CAP"
  // Income / profitability
  | "REVENUE"
  | "GROSS_PROFIT"
  | "OPERATING_INCOME"
  | "NET_INCOME"
  | "EBITDA"
  | "EPS"
  | "GROSS_MARGIN"
  | "OPERATING_MARGIN"
  | "PROFIT_MARGIN"
  // Cash / quality
  | "FREE_CASH_FLOW"
  | "ROE"
  | "ROA"
  // Balance / risk
  | "DEBT_TO_EQUITY"
  | "CURRENT_RATIO"
  // Valuation
  | "PE"
  | "PB"
  // Growth
  | "REVENUE_GROWTH";

/** `SECTOR`/`INDUSTRY` are the only text-valued fact types; every other `CompanyFactType` is numeric — enforced structurally below via a discriminated union rather than a loose `valueType` tag, matching this codebase's own preference for real discriminated unions (`MemoryPayload`, `ReasoningConclusion`, ...) over stringly-typed shape flags. */
export type CompanyFactTextType = "SECTOR" | "INDUSTRY";
export type CompanyFactNumericType = Exclude<CompanyFactType, CompanyFactTextType>;

type CompanyFactCommon = {
  id: string;
  assetSymbol: string;
  /**
   * The real fiscal period end this fact's underlying figure was reported
   * for, when known. Always `null` in V1: `lib/market-data.ts`'s existing
   * income-statement/cash-flow-statement parsing doesn't currently capture
   * FMP's own period/date field (see `builder.ts`'s doc comment), and TTM
   * ratios/growth-rate figures are rolling windows with no single discrete
   * period end at all. An honest `null` here, never a guessed date — see
   * the Fundamental Trend Rule this phase is bound by.
   */
  fiscalPeriodEnd: string | null;
  /** When this fact is considered true-as-of. Always equal to `observedAt` in V1 (no distinct fiscal date is parsed yet) — kept as its own field so a future phase that DOES parse a real period date can populate it without a contract change. */
  effectiveAt: string;
  observedAt: string;
  /**
   * Reuses `MarketFact.isSimulated`'s exact vocabulary. Always `false` in
   * practice: `getCompanyFundamentals()` has no simulated-fallback path at
   * all (unlike `MarketQuote`) — either real FMP data existed and this fact
   * was built from it, or it didn't and no fact exists. Kept for
   * consistency with the Phase 5A provenance-envelope convention every
   * fact family shares, not because this family can currently produce
   * `true`.
   */
  isSimulated: boolean;
};

export type CompanyFact =
  | (CompanyFactCommon & { factType: CompanyFactTextType; value: string })
  | (CompanyFactCommon & { factType: CompanyFactNumericType; value: number });
