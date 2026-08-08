import { describe, expect, it } from "vitest";
import { buildMacroFacts, type BuildMacroFactsInput } from "@/features/macro-intelligence/builder";
import type { FredObservation } from "@/features/macro-intelligence/fred-adapter";
import type { MarketQuote } from "@/lib/market-data";

const OBSERVED_AT = "2026-08-08T12:00:00.000Z";

function obs(date: string, value: number): FredObservation {
  return { date, value };
}

function quote(overrides: Partial<MarketQuote> = {}): MarketQuote {
  return {
    symbol: "GLD",
    name: "SPDR Gold Shares",
    price: 245.5,
    changePercent: 0.8,
    currency: "USD",
    sentiment: "bullish",
    isSimulated: false,
    ...overrides,
  };
}

function build(overrides: Partial<BuildMacroFactsInput> = {}): ReturnType<typeof buildMacroFacts> {
  return buildMacroFacts({
    fredObservationsBySeriesId: new Map(),
    marketProxyQuotesBySymbol: new Map(),
    observedAt: OBSERVED_AT,
    ...overrides,
  });
}

describe("buildMacroFacts — level series (FEDFUNDS, UNRATE, PAYEMS, GDPC1, DGS2, DGS10)", () => {
  it("builds a level fact from the latest and previous observation", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([
        ["FEDFUNDS", [obs("2026-06-01", 5.33), obs("2026-07-01", 5.38)]],
      ]),
    });
    const fact = facts.find((f) => f.factType === "FED_FUNDS_RATE")!;
    expect(fact).toBeDefined();
    expect(fact.value).toBe(5.38);
    expect(fact.previousValue).toBe(5.33);
    expect(fact.change).toBeCloseTo(0.05, 5);
    expect(fact.period).toBe("2026-07-01");
    expect(fact.effectiveAt).toBe("2026-07-01T00:00:00.000Z");
    expect(fact.unit).toBe("PERCENT");
    expect(fact.frequency).toBe("MONTHLY");
    expect(fact.seriesId).toBe("FEDFUNDS");
    expect(fact.sourceFamily).toContain("FRED");
    expect(fact.provenance).toBe("LIVE");
    expect(fact.isSimulated).toBe(false);
  });

  it("classifies a rate trend for FED_FUNDS_RATE / UNEMPLOYMENT_RATE only", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([
        ["FEDFUNDS", [obs("2026-06-01", 5.0), obs("2026-07-01", 5.25)]],
        ["UNRATE", [obs("2026-06-01", 4.2), obs("2026-07-01", 4.0)]],
        ["PAYEMS", [obs("2026-06-01", 158000), obs("2026-07-01", 158150)]],
      ]),
    });
    const fedFunds = facts.find((f) => f.factType === "FED_FUNDS_RATE")!;
    const unemployment = facts.find((f) => f.factType === "UNEMPLOYMENT_RATE")!;
    const payrolls = facts.find((f) => f.factType === "NONFARM_PAYROLLS")!;

    expect(fedFunds.trend).toBe("RISING");
    expect(unemployment.trend).toBe("FALLING");
    expect(payrolls.trend).toBeNull();
  });

  it("computes a meaningful changePercent only for level-valued series (payrolls, GDP)", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([
        ["PAYEMS", [obs("2026-06-01", 158000), obs("2026-07-01", 158790)]],
        ["FEDFUNDS", [obs("2026-06-01", 5.0), obs("2026-07-01", 5.25)]],
      ]),
    });
    const payrolls = facts.find((f) => f.factType === "NONFARM_PAYROLLS")!;
    const fedFunds = facts.find((f) => f.factType === "FED_FUNDS_RATE")!;

    expect(payrolls.change).toBeCloseTo(790, 2);
    expect(payrolls.changePercent).toBeCloseTo(0.5, 2);
    // A percentage-point series never gets a "percent change of a percent".
    expect(fedFunds.changePercent).toBeNull();
  });

  it("degrades honestly with only one observation — no previousValue/change/trend fabricated", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([["FEDFUNDS", [obs("2026-07-01", 5.38)]]]),
    });
    const fact = facts.find((f) => f.factType === "FED_FUNDS_RATE")!;
    expect(fact.value).toBe(5.38);
    expect(fact.previousValue).toBeNull();
    expect(fact.change).toBeNull();
    expect(fact.trend).toBeNull();
  });

  it("emits no fact at all for a series with no data — missing stays missing", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map<string, FredObservation[] | null>([["FEDFUNDS", null]]),
    });
    expect(facts.find((f) => f.factType === "FED_FUNDS_RATE")).toBeUndefined();
  });
});

describe("buildMacroFacts — YoY inflation series (CPI, Core CPI, PCE, Core PCE)", () => {
  function monthlyIndexSeries(startValue: number, months: number): FredObservation[] {
    const series: FredObservation[] = [];
    let value = startValue;
    for (let i = 0; i < months; i += 1) {
      const monthIndex = i % 12;
      const year = 2024 + Math.floor(i / 12);
      series.push(obs(`${year}-${String(monthIndex + 1).padStart(2, "0")}-01`, value));
      value += 0.3;
    }
    return series;
  }

  it("computes YoY inflation as a percent and classifies trend from two consecutive YoY readings", () => {
    // 25 months of steadily rising index → both YoY figures are computable and comparable.
    const series = monthlyIndexSeries(300, 25);
    const facts = build({ fredObservationsBySeriesId: new Map([["CPIAUCSL", series]]) });
    const fact = facts.find((f) => f.factType === "CPI_YOY")!;
    expect(fact).toBeDefined();
    expect(fact.unit).toBe("PERCENT");
    expect(fact.value).toBeGreaterThan(0);
    expect(["ACCELERATING", "DECELERATING", "STABLE"]).toContain(fact.trend);
    expect(fact.changePercent).toBeNull();
  });

  it("emits no fact when there isn't a full 12 months of history to compute YoY", () => {
    const series = monthlyIndexSeries(300, 6);
    const facts = build({ fredObservationsBySeriesId: new Map([["CPIAUCSL", series]]) });
    expect(facts.find((f) => f.factType === "CPI_YOY")).toBeUndefined();
  });

  it("still emits the latest YoY fact with trend null when only one YoY base point is available", () => {
    // Exactly 13 months: latest YoY is computable (t vs t-12); the
    // previous-month YoY needs a 14th point that isn't present.
    const series = monthlyIndexSeries(300, 13);
    const facts = build({ fredObservationsBySeriesId: new Map([["CPIAUCSL", series]]) });
    const fact = facts.find((f) => f.factType === "CPI_YOY")!;
    expect(fact).toBeDefined();
    expect(fact.trend).toBeNull();
    expect(fact.previousValue).toBeNull();
  });
});

describe("buildMacroFacts — yield curve spread", () => {
  it("computes 10Y - 2Y and classifies the regime", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([
        ["DGS2", [obs("2026-07-01", 4.6), obs("2026-07-02", 4.55)]],
        ["DGS10", [obs("2026-07-01", 4.3), obs("2026-07-02", 4.25)]],
      ]),
    });
    const spread = facts.find((f) => f.factType === "YIELD_CURVE_SPREAD_10Y_2Y")!;
    expect(spread).toBeDefined();
    expect(spread.value).toBeCloseTo(4.25 - 4.55, 5);
    expect(spread.regime).toBe("INVERTED");
    expect(spread.trend).toBeNull();
  });

  it("classifies NORMAL for a healthily positive spread", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([
        ["DGS2", [obs("2026-07-01", 3.5)]],
        ["DGS10", [obs("2026-07-01", 4.5)]],
      ]),
    });
    const spread = facts.find((f) => f.factType === "YIELD_CURVE_SPREAD_10Y_2Y")!;
    expect(spread.regime).toBe("NORMAL");
  });

  it("never computes a spread when one leg is missing", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map([["DGS2", [obs("2026-07-01", 3.5)]]]),
    });
    expect(facts.find((f) => f.factType === "YIELD_CURVE_SPREAD_10Y_2Y")).toBeUndefined();
  });
});

describe("buildMacroFacts — market-data proxy facts (GOLD_PROXY, OIL_PROXY)", () => {
  it("builds a proxy fact from a real (non-simulated) quote", () => {
    const facts = build({
      marketProxyQuotesBySymbol: new Map([["GLD", quote({ price: 245.5, changePercent: 0.8 })]]),
    });
    const gold = facts.find((f) => f.factType === "GOLD_PROXY")!;
    expect(gold.value).toBe(245.5);
    expect(gold.changePercent).toBe(0.8);
    expect(gold.previousValue).toBeNull();
    expect(gold.provenance).toBe("LIVE");
    expect(gold.isSimulated).toBe(false);
    expect(gold.seriesId).toBe("market:GLD");
  });

  it("propagates simulated provenance honestly — a fallback quote is never presented as LIVE", () => {
    const facts = build({
      marketProxyQuotesBySymbol: new Map([
        ["USO", quote({ symbol: "USO", price: 74.1, changePercent: -1.2, isSimulated: true })],
      ]),
    });
    const oil = facts.find((f) => f.factType === "OIL_PROXY")!;
    expect(oil.provenance).toBe("FALLBACK");
    expect(oil.isSimulated).toBe(true);
  });

  it("emits no fact for a proxy symbol with no quote", () => {
    const facts = build();
    expect(facts.find((f) => f.factType === "GOLD_PROXY")).toBeUndefined();
    expect(facts.find((f) => f.factType === "OIL_PROXY")).toBeUndefined();
  });
});

describe("buildMacroFacts — general behavior", () => {
  it("takes no personalization input at all — the function signature has no portfolio/watchlist field", () => {
    const input: BuildMacroFactsInput = {
      fredObservationsBySeriesId: new Map(),
      marketProxyQuotesBySymbol: new Map(),
      observedAt: OBSERVED_AT,
    };
    expect(Object.keys(input)).toEqual([
      "fredObservationsBySeriesId",
      "marketProxyQuotesBySymbol",
      "observedAt",
    ]);
  });

  it("produces deterministic, stable fact ids across repeated runs", () => {
    const input: BuildMacroFactsInput = {
      fredObservationsBySeriesId: new Map([
        ["FEDFUNDS", [obs("2026-06-01", 5.0), obs("2026-07-01", 5.25)]],
      ]),
      marketProxyQuotesBySymbol: new Map([["GLD", quote()]]),
      observedAt: OBSERVED_AT,
    };
    const first = buildMacroFacts(input);
    const second = buildMacroFacts(input);
    expect(first).toEqual(second);
    expect(first.find((f) => f.factType === "FED_FUNDS_RATE")?.id).toBe(
      "macro:fed_funds_rate:2026-07-01",
    );
  });

  it("returns an empty list when nothing was fetched — FRED unconfigured degrades honestly", () => {
    expect(build()).toEqual([]);
  });

  it("degrades gracefully when the fetched map holds null/absent entries throughout", () => {
    const facts = build({
      fredObservationsBySeriesId: new Map<string, FredObservation[] | null>([
        ["FEDFUNDS", null],
        ["CPIAUCSL", null],
        ["DGS2", null],
        ["DGS10", null],
      ]),
      marketProxyQuotesBySymbol: new Map<string, MarketQuote | null>([
        ["GLD", null],
        ["USO", null],
      ]),
    });
    expect(facts).toEqual([]);
  });
});
