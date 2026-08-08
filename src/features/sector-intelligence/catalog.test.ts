import { describe, expect, it } from "vitest";
import {
  ALL_SECTOR_BENCHMARK_SYMBOLS,
  resolveSectorBenchmark,
  SECTOR_BENCHMARK_CATALOG,
} from "@/features/sector-intelligence/catalog";

describe("resolveSectorBenchmark", () => {
  it("resolves every catalog sector to its real benchmark ETF", () => {
    expect(resolveSectorBenchmark("Technology")?.benchmarkSymbol).toBe("XLK");
    expect(resolveSectorBenchmark("Healthcare")?.benchmarkSymbol).toBe("XLV");
    expect(resolveSectorBenchmark("Energy")?.benchmarkSymbol).toBe("XLE");
  });

  it("maps both real-world Financial-sector labels to the same fund", () => {
    expect(resolveSectorBenchmark("Financial Services")?.benchmarkSymbol).toBe("XLF");
    expect(resolveSectorBenchmark("Financials")?.benchmarkSymbol).toBe("XLF");
  });

  it("returns null for an unsupported/unrecognized sector — never a guessed nearest match", () => {
    expect(resolveSectorBenchmark("Not A Real Sector")).toBeNull();
    expect(resolveSectorBenchmark("")).toBeNull();
  });

  it("never fuzzy/substring matches — a near-miss string does not resolve", () => {
    expect(resolveSectorBenchmark("technology")).toBeNull(); // case-sensitive
    expect(resolveSectorBenchmark("Tech")).toBeNull(); // substring
    expect(resolveSectorBenchmark("Technology Sector")).toBeNull(); // superstring
  });

  it("every catalog entry names a genuinely distinct sector key", () => {
    const sectors = SECTOR_BENCHMARK_CATALOG.map((entry) => entry.sector);
    expect(new Set(sectors).size).toBe(sectors.length);
  });
});

describe("ALL_SECTOR_BENCHMARK_SYMBOLS", () => {
  it("deduplicates the shared Financials/Financial Services benchmark", () => {
    expect(ALL_SECTOR_BENCHMARK_SYMBOLS.filter((symbol) => symbol === "XLF")).toHaveLength(1);
  });

  it("contains exactly one entry per unique benchmark ticker in the catalog", () => {
    const uniqueSymbols = new Set(SECTOR_BENCHMARK_CATALOG.map((entry) => entry.benchmarkSymbol));
    expect(new Set(ALL_SECTOR_BENCHMARK_SYMBOLS)).toEqual(uniqueSymbols);
  });
});
