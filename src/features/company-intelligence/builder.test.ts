import { describe, expect, it } from "vitest";
import { buildCompanyFacts } from "@/features/company-intelligence/builder";
import { findCompanyFact } from "@/features/company-intelligence";
import type { CompanyFundamentals } from "@/lib/market-data";

const NOW = "2026-06-15T12:00:00.000Z";

const FULL_FUNDAMENTALS: CompanyFundamentals = {
  sector: "Technology",
  industry: "Consumer Electronics",
  marketCap: 3_000_000_000_000,
  volume: 52_000_000,
  peRatio: 28.5,
  eps: 6.1,
  profitMargin: 0.25,
  revenueGrowth: 0.08,
  pbRatio: 45.2,
  roe: 1.5,
  roa: 0.28,
  debtToEquity: 1.9,
  currentRatio: 0.98,
  grossMargin: 0.44,
  operatingMargin: 0.3,
  financials: {
    revenue: 385_000_000_000,
    grossProfit: 170_000_000_000,
    operatingIncome: 115_000_000_000,
    netIncome: 97_000_000_000,
    ebitda: 130_000_000_000,
    freeCashFlow: 100_000_000_000,
  },
};

const EMPTY_FUNDAMENTALS: CompanyFundamentals = {
  sector: null,
  industry: null,
  marketCap: 0,
  volume: null,
  peRatio: null,
  eps: null,
  profitMargin: null,
  revenueGrowth: null,
  pbRatio: null,
  roe: null,
  roa: null,
  debtToEquity: null,
  currentRatio: null,
  grossMargin: null,
  operatingMargin: null,
  financials: null,
};

describe("buildCompanyFacts — normalization from already-fetched fundamentals, no I/O", () => {
  it("emits one fact per real value, all 19 supported fact types for a fully-populated symbol", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    const types = facts.map((f) => f.factType).sort();
    expect(types).toEqual(
      [
        "CURRENT_RATIO",
        "DEBT_TO_EQUITY",
        "EBITDA",
        "EPS",
        "FREE_CASH_FLOW",
        "GROSS_MARGIN",
        "GROSS_PROFIT",
        "INDUSTRY",
        "MARKET_CAP",
        "NET_INCOME",
        "OPERATING_INCOME",
        "OPERATING_MARGIN",
        "PB",
        "PE",
        "PROFIT_MARGIN",
        "REVENUE",
        "REVENUE_GROWTH",
        "ROA",
        "ROE",
        "SECTOR",
      ].sort(),
    );
  });

  it("normalizes real numeric fields onto numeric facts, matching the source value exactly", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    const revenue = findCompanyFact(facts, "AAPL", "REVENUE");
    expect(revenue?.value).toBe(FULL_FUNDAMENTALS.financials!.revenue);
    expect(typeof revenue?.value).toBe("number");
  });

  it("real sector/industry are independent text facts, never derived from or equated with AssetCategory", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    const sector = findCompanyFact(facts, "AAPL", "SECTOR");
    expect(sector?.value).toBe("Technology");
    expect(typeof sector?.value).toBe("string");
    const industry = findCompanyFact(facts, "AAPL", "INDUSTRY");
    expect(industry?.value).toBe("Consumer Electronics");
  });

  it("missing sector remains missing — never a fabricated/substituted value", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "BTC", fundamentals: { ...FULL_FUNDAMENTALS, sector: null } }],
      observedAt: NOW,
    });
    expect(findCompanyFact(facts, "BTC", "SECTOR")).toBeNull();
  });

  it("every null/zero field produces no fact at all — never a fabricated fact", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "UNKNOWN", fundamentals: EMPTY_FUNDAMENTALS }],
      observedAt: NOW,
    });
    expect(facts).toEqual([]);
  });

  it("partial data produces only the facts it can honestly support", () => {
    const facts = buildCompanyFacts({
      holdings: [
        {
          symbol: "PARTIAL",
          fundamentals: { ...EMPTY_FUNDAMENTALS, sector: "Financials", peRatio: 12.4 },
        },
      ],
      observedAt: NOW,
    });
    expect(facts.map((f) => f.factType).sort()).toEqual(["PE", "SECTOR"]);
  });

  it("every emitted fact is honestly labeled real (isSimulated: false) — this builder never receives a simulated fallback", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    expect(facts.every((f) => f.isSimulated === false)).toBe(true);
  });

  it("fiscalPeriodEnd is honestly null in V1 (no fiscal period is currently parsed) — effectiveAt defaults to observedAt", () => {
    const facts = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    expect(facts.every((f) => f.fiscalPeriodEnd === null)).toBe(true);
    expect(facts.every((f) => f.effectiveAt === NOW)).toBe(true);
  });

  it("handles an empty holdings list safely", () => {
    expect(buildCompanyFacts({ holdings: [], observedAt: NOW })).toEqual([]);
  });
});

describe("buildCompanyFacts — CompanyFact identity stability (Unified Insight dedup prep)", () => {
  it("the same (symbol, factType) on the same calendar day always produces the same fact id", () => {
    const first = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    const second = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: "2026-06-15T23:59:59.000Z", // same calendar day, different time
    });
    expect(first.map((f) => f.id).sort()).toEqual(second.map((f) => f.id).sort());
  });

  it("every fact id is unique within one build", () => {
    const facts = buildCompanyFacts({
      holdings: [
        { symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS },
        { symbol: "MSFT", fundamentals: FULL_FUNDAMENTALS },
      ],
      observedAt: NOW,
    });
    const ids = facts.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("a different calendar day produces a different fact id", () => {
    const first = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: NOW,
    });
    const second = buildCompanyFacts({
      holdings: [{ symbol: "AAPL", fundamentals: FULL_FUNDAMENTALS }],
      observedAt: "2026-06-16T12:00:00.000Z",
    });
    const firstSector = findCompanyFact(first, "AAPL", "SECTOR")!;
    const secondSector = findCompanyFact(second, "AAPL", "SECTOR")!;
    expect(firstSector.id).not.toBe(secondSector.id);
  });
});
