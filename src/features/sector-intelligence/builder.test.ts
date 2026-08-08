import { describe, expect, it } from "vitest";
import {
  buildSectorFacts,
  MAX_SECTOR_BENCHMARKS_PER_REQUEST,
  selectSectorsForBenchmarking,
  type BuildSectorFactsInput,
  type SectorBenchmarkHistoryInput,
  type SectorHoldingInput,
} from "@/features/sector-intelligence/builder";
import type { AssetChartPoint } from "@/lib/market-data";
import type { SectorFact } from "@/features/sector-intelligence/types";

const OBSERVED_AT = "2026-08-08T12:00:00.000Z";
const SERIES_LENGTH = 130; // > 120 (the largest MOMENTUM_WINDOWS window) + 1

/** A flat 130-point series with an EXACT `returnPercent` move over the last `windowTradingDays` trading days — every other point stays flat, so only the two endpoints `computeMomentum`/`computeBenchmarkRelativeReturn` actually read matter. */
function buildWindowSeries(
  windowTradingDays: number,
  returnPercent: number,
  length = SERIES_LENGTH,
): AssetChartPoint[] {
  const points: AssetChartPoint[] = Array.from({ length }, (_, i) => ({
    date: `day-${i}`,
    price: 100,
  }));
  const startIndex = length - 1 - windowTradingDays;
  const startPrice = 100;
  const endPrice = startPrice * (1 + returnPercent / 100);
  points[startIndex] = { date: `day-${startIndex}`, price: startPrice };
  points[length - 1] = { date: `day-${length - 1}`, price: endPrice };
  return points;
}

const WINDOW_5D_TRADING_DAYS = 5;

function holding(overrides: Partial<SectorHoldingInput> = {}): SectorHoldingInput {
  return {
    symbol: "AAPL",
    sector: "Technology",
    industry: "Consumer Electronics",
    historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 0),
    ...overrides,
  };
}

function benchmark(
  overrides: Partial<SectorBenchmarkHistoryInput> = {},
): SectorBenchmarkHistoryInput {
  return {
    sector: "Technology",
    benchmarkSymbol: "XLK",
    historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 0),
    ...overrides,
  };
}

function marketBenchmark(returnPercent = 0): BuildSectorFactsInput["marketBenchmark"] {
  return { symbol: "SPX", closes: buildWindowSeries(WINDOW_5D_TRADING_DAYS, returnPercent) };
}

function build(
  overrides: Partial<BuildSectorFactsInput> = {},
): ReturnType<typeof buildSectorFacts> {
  return buildSectorFacts({
    holdings: [holding()],
    sectorBenchmarks: [benchmark()],
    marketBenchmark: marketBenchmark(),
    observedAt: OBSERVED_AT,
    ...overrides,
  });
}

function findFact(
  facts: ReturnType<typeof buildSectorFacts>,
  factType: SectorFact["factType"],
  window = "5D",
  assetSymbol: string | null = null,
): SectorFact | undefined {
  return facts.find(
    (fact) =>
      fact.factType === factType && fact.window === window && fact.assetSymbol === assetSymbol,
  );
}

/** Narrows a `MOVE_CLASSIFICATION` fact so `classificationReasons` (the categorical branch's own field) is accessible — the numeric factTypes are grouped into one shared union branch (mirroring `CompanyFact`'s own discriminated-union shape), so this specific literal is the only one `Extract` can narrow to individually. */
function asClassificationFact(
  fact: SectorFact | undefined,
): Extract<SectorFact, { factType: "MOVE_CLASSIFICATION" }> {
  if (!fact || fact.factType !== "MOVE_CLASSIFICATION") {
    throw new Error("Expected a MOVE_CLASSIFICATION fact");
  }
  return fact;
}

describe("buildSectorFacts — real sector/industry propagation", () => {
  it("carries the exact real sector/industry passed in, never a substitute", () => {
    const facts = build({
      holdings: [
        holding({ symbol: "MSFT", sector: "Technology", industry: "Software—Infrastructure" }),
      ],
    });
    const relative = findFact(facts, "SECTOR_RELATIVE_RETURN", "5D", "MSFT")!;
    expect(relative.sector).toBe("Technology");
    expect(relative.industry).toBe("Software—Infrastructure");
  });

  it("carries a null industry honestly when this run has none — never a fabricated one", () => {
    const facts = build({ holdings: [holding({ industry: null })] });
    const relative = findFact(facts, "SECTOR_RELATIVE_RETURN", "5D", "AAPL")!;
    expect(relative.industry).toBeNull();
  });

  it("a sector-wide fact never carries a per-holding industry", () => {
    const facts = build();
    const sectorReturn = findFact(facts, "SECTOR_BENCHMARK_RETURN")!;
    expect(sectorReturn.industry).toBeNull();
    expect(sectorReturn.assetSymbol).toBeNull();
  });
});

describe("buildSectorFacts — missing sector / unsupported benchmark", () => {
  it("produces no per-holding facts for a holding whose sector has no fetched benchmark", () => {
    const facts = build({
      holdings: [holding({ symbol: "XYZ", sector: "Not A Real Sector" })],
      sectorBenchmarks: [benchmark()], // only "Technology" was fetched
    });
    expect(facts.find((f) => f.assetSymbol === "XYZ")).toBeUndefined();
  });

  it("degrades to no facts at all with no holdings and no benchmarks", () => {
    expect(build({ holdings: [], sectorBenchmarks: [] })).toEqual([]);
  });
});

describe("buildSectorFacts — sector benchmark return / momentum", () => {
  it("computes the sector ETF's own return for every supported window", () => {
    const facts = build({
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 4) }),
      ],
    });
    const fact = findFact(facts, "SECTOR_BENCHMARK_RETURN")!;
    expect(fact).toBeDefined();
    expect(fact.value).toBeCloseTo(4, 5);
    expect(fact.benchmarkSymbol).toBe("XLK");
    expect(fact.sourceFamily).toContain("Sector ETF");
  });

  it("emits no benchmark-return fact for a window with insufficient sector history", () => {
    const facts = build({
      sectorBenchmarks: [benchmark({ historicalPrices: buildWindowSeries(3, 4, 4) })], // too short for 5D+
    });
    expect(findFact(facts, "SECTOR_BENCHMARK_RETURN", "5D")).toBeUndefined();
  });
});

describe("buildSectorFacts — asset-vs-sector relative return", () => {
  it("computes the asset's return minus its sector benchmark's return", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 6) })],
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 2) }),
      ],
    });
    const fact = findFact(facts, "SECTOR_RELATIVE_RETURN", "5D", "AAPL")!;
    expect(fact.value).toBeCloseTo(4, 5); // 6% asset - 2% sector
    expect(fact.benchmarkSymbol).toBe("XLK");
    expect(fact.sector).toBe("Technology");
  });
});

describe("buildSectorFacts — sector-vs-market comparison", () => {
  it("computes the sector benchmark's return minus the market benchmark's return", () => {
    const facts = build({
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 5) }),
      ],
      marketBenchmark: marketBenchmark(1),
    });
    const fact = findFact(facts, "SECTOR_VS_MARKET_RETURN")!;
    expect(fact.value).toBeCloseTo(4, 5); // 5% sector - 1% market
    expect(fact.benchmarkSymbol).toBe("SPX");
  });

  it("emits no sector-vs-market fact when there is no market benchmark this run", () => {
    const facts = build({ marketBenchmark: null });
    expect(findFact(facts, "SECTOR_VS_MARKET_RETURN")).toBeUndefined();
  });
});

describe("buildSectorFacts — move classification", () => {
  it("classifies COMPANY_SPECIFIC end to end", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, -8) })],
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 0) }),
      ],
      marketBenchmark: marketBenchmark(0),
    });
    const fact = asClassificationFact(findFact(facts, "MOVE_CLASSIFICATION", "5D", "AAPL"));
    expect(fact.value).toBe("COMPANY_SPECIFIC");
    expect(fact.classificationReasons.length).toBeGreaterThan(0);
  });

  it("classifies SECTOR_ALIGNED end to end", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, -6) })],
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, -6.2) }),
      ],
      marketBenchmark: marketBenchmark(0),
    });
    expect(findFact(facts, "MOVE_CLASSIFICATION", "5D", "AAPL")!.value).toBe("SECTOR_ALIGNED");
  });

  it("classifies MARKET_ALIGNED end to end", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 5) })],
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 5.1) }),
      ],
      marketBenchmark: marketBenchmark(4.9),
    });
    expect(findFact(facts, "MOVE_CLASSIFICATION", "5D", "AAPL")!.value).toBe("MARKET_ALIGNED");
  });

  it("classifies MIXED end to end", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 6) })],
      sectorBenchmarks: [
        benchmark({ historicalPrices: buildWindowSeries(WINDOW_5D_TRADING_DAYS, 2) }),
      ],
      marketBenchmark: marketBenchmark(5),
    });
    expect(findFact(facts, "MOVE_CLASSIFICATION", "5D", "AAPL")!.value).toBe("MIXED");
  });

  it("classifies UNKNOWN when there is no market benchmark this run", () => {
    const facts = build({ marketBenchmark: null });
    const fact = asClassificationFact(findFact(facts, "MOVE_CLASSIFICATION", "5D", "AAPL"));
    expect(fact.value).toBe("UNKNOWN");
    expect(fact.classificationReasons).toEqual(["insufficient-data"]);
  });

  it("never states or implies WHY a move happened — only structured classification fields", () => {
    const fact = asClassificationFact(findFact(build(), "MOVE_CLASSIFICATION", "5D", "AAPL"));
    expect(Object.keys(fact).sort()).toEqual(
      [
        "id",
        "factType",
        "sector",
        "industry",
        "assetSymbol",
        "affectedAssets",
        "window",
        "benchmarkSymbol",
        "previousValue",
        "value",
        "classificationReasons",
        "observedAt",
        "sourceFamily",
        "provenance",
        "isSimulated",
      ].sort(),
    );
  });
});

describe("buildSectorFacts — provenance / simulation integrity", () => {
  it("every V1 fact is LIVE and never simulated — the historical-price path has no simulated fallback", () => {
    for (const fact of build()) {
      expect(fact.provenance).toBe("LIVE");
      expect(fact.isSimulated).toBe(false);
    }
  });
});

describe("buildSectorFacts — affectedAssets (relevance, never truth)", () => {
  it("lists every real holding sharing the sector, independent of the fact's own value", () => {
    const facts = build({
      holdings: [
        holding({ symbol: "AAPL" }),
        holding({ symbol: "MSFT" }),
        holding({ symbol: "TSLA", sector: "Consumer Cyclical" }),
      ],
      sectorBenchmarks: [
        benchmark({ sector: "Technology" }),
        benchmark({ sector: "Consumer Cyclical", benchmarkSymbol: "XLY" }),
      ],
    });
    const sectorReturn = findFact(facts, "SECTOR_BENCHMARK_RETURN")!;
    expect(sectorReturn.affectedAssets).toEqual(["AAPL", "MSFT"]);
  });

  it("personalization never changes a sector-wide fact's value — only affectedAssets differs", () => {
    const withOneHolding = build({ holdings: [holding({ symbol: "AAPL" })] });
    const withTwoHoldings = build({
      holdings: [holding({ symbol: "AAPL" }), holding({ symbol: "MSFT" })],
    });
    const factA = findFact(withOneHolding, "SECTOR_BENCHMARK_RETURN")!;
    const factB = findFact(withTwoHoldings, "SECTOR_BENCHMARK_RETURN")!;
    expect(factA.value).toBe(factB.value);
    expect(factA.affectedAssets).not.toEqual(factB.affectedAssets);
  });
});

describe("buildSectorFacts — insufficient historical data", () => {
  it("emits no numeric relative-return fact for a holding with too little price history", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: [{ date: "day-0", price: 100 }] })],
    });
    expect(findFact(facts, "SECTOR_RELATIVE_RETURN", "5D", "AAPL")).toBeUndefined();
  });

  it("still emits a MOVE_CLASSIFICATION fact, honestly UNKNOWN — insufficient data has a real answer", () => {
    const facts = build({
      holdings: [holding({ historicalPrices: [{ date: "day-0", price: 100 }] })],
    });
    const rawFact = findFact(facts, "MOVE_CLASSIFICATION", "5D", "AAPL");
    expect(rawFact).toBeDefined();
    const fact = asClassificationFact(rawFact);
    expect(fact.value).toBe("UNKNOWN");
    expect(fact.classificationReasons).toEqual(["insufficient-data"]);
  });
});

describe("buildSectorFacts — deterministic IDs / repeatability", () => {
  it("produces stable ids and byte-identical output across repeated runs", () => {
    const input: BuildSectorFactsInput = {
      holdings: [holding()],
      sectorBenchmarks: [benchmark()],
      marketBenchmark: marketBenchmark(),
      observedAt: OBSERVED_AT,
    };
    const first = buildSectorFacts(input);
    const second = buildSectorFacts(input);
    expect(first).toEqual(second);
    const relative = findFact(first, "SECTOR_RELATIVE_RETURN", "5D", "AAPL")!;
    expect(relative.id).toBe("sector:sector_relative_return:technology:AAPL:5D:2026-08-08");
  });
});

describe("selectSectorsForBenchmarking", () => {
  it("dedupes by sector and excludes unsupported sectors", () => {
    const selected = selectSectorsForBenchmarking([
      { symbol: "AAPL", sector: "Technology" },
      { symbol: "MSFT", sector: "Technology" },
      { symbol: "XOM", sector: "Energy" },
      { symbol: "ZZZ", sector: "Not A Real Sector" },
    ]);
    expect(selected).toEqual(["Energy", "Technology"]);
  });

  it("caps selection at MAX_SECTOR_BENCHMARKS_PER_REQUEST", () => {
    const holdings = [
      { symbol: "A", sector: "Technology" },
      { symbol: "B", sector: "Healthcare" },
      { symbol: "C", sector: "Financials" },
      { symbol: "D", sector: "Energy" },
      { symbol: "E", sector: "Industrials" },
      { symbol: "F", sector: "Utilities" },
      { symbol: "G", sector: "Real Estate" },
    ];
    expect(selectSectorsForBenchmarking(holdings)).toHaveLength(MAX_SECTOR_BENCHMARKS_PER_REQUEST);
  });

  it("is deterministic and safe for empty input", () => {
    expect(selectSectorsForBenchmarking([])).toEqual([]);
  });
});
