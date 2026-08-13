import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/market-scanner/persistence", () => ({
  getMarketScannerRepository: vi.fn(async () => {
    throw new Error("real persistence must not be reached from tests");
  }),
}));

import { runMarketScanner } from "@/features/market-scanner/service";
import { createInMemoryMarketScannerRepository } from "@/features/market-scanner/in-memory-repository";
import {
  buildCheapPulseSnapshot,
  SCANNER_FIXTURE_EVALUATED_AT,
} from "@/features/market-scanner/test-fixtures";
import type { MarketUniverseCandidate, CheapPulseSnapshot } from "@/features/market-scanner/types";

const NVDA: MarketUniverseCandidate = {
  symbol: "NVDA",
  name: "NVIDIA Corp",
  assetClass: "us-stock",
  coverage: "SUPPORTED",
};

describe("market-scanner/service — runMarketScanner", () => {
  it("1. Scenario A — unknown-symbol discovery: a real, strong-moving, never-held/watchlisted symbol is discovered and enriched with zero user input", async () => {
    const repository = createInMemoryMarketScannerRepository();
    const result = await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [buildCheapPulseSnapshot({ changePercent: 9 })],
    });

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].symbol).toBe("NVDA");
    expect(result.candidates[0].filter.qualifies).toBe(true);
    expect(result.candidates[0].enrichment).not.toBeNull();
    expect(result.filteredCount).toBe(1);
    expect(result.enrichedCount).toBe(1);
  });

  it("2. no user-tracking dependency — runMarketScanner's own signature takes no userId/holdings/watchlist at all", async () => {
    const repository = createInMemoryMarketScannerRepository();
    // TypeScript itself enforces this (RunMarketScannerParams has no userId
    // field) — this call additionally proves it functions with zero
    // personal context supplied.
    const result = await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [],
    });
    expect(result.candidates).toEqual([]);
  });

  it("3. global/shared computation — the SAME record persists across two independent calls (no per-user partitioning)", async () => {
    const repository = createInMemoryMarketScannerRepository();
    await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [buildCheapPulseSnapshot({ changePercent: 9 })],
    });
    const stored = await repository.listCandidates();
    expect(stored).toHaveLength(1);
    expect(stored[0].candidateId).toBe("global:us-stock:NVDA");

    const second = await runMarketScanner({
      evaluatedAt: "2026-08-13T13:00:00.000Z",
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [buildCheapPulseSnapshot({ changePercent: 9 })],
    });
    expect(second.candidates[0].firstDetectedAt).toBe(SCANNER_FIXTURE_EVALUATED_AT);
    expect(await repository.listCandidates()).toHaveLength(1); // one canonical record
  });

  it("4. provider failure (empty universe) degrades to an empty, honest result — never throws, never fabricates", async () => {
    const repository = createInMemoryMarketScannerRepository();
    const result = await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [],
    });
    expect(result.candidates).toEqual([]);
    expect(result.universeSize).toBe(0);
  });

  it("5. simulated candidates are fail-closed — hidden from qualifying/enrichment, never persisted as real", async () => {
    const repository = createInMemoryMarketScannerRepository();
    const result = await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [
        buildCheapPulseSnapshot({ changePercent: 20, isSimulated: true }),
      ],
    });
    expect(result.candidates[0].filter.qualifies).toBe(false);
    expect(result.candidates[0].enrichment).toBeNull();
    expect(result.enrichedCount).toBe(0);
  });

  it("6. candidate filtering runs before expensive enrichment — the enrichment fetcher is only ever called with the filter-qualifying subset", async () => {
    const repository = createInMemoryMarketScannerRepository();
    const universe: MarketUniverseCandidate[] = [
      { symbol: "STRONG", name: "Strong Co", assetClass: "us-stock", coverage: "SUPPORTED" },
      { symbol: "WEAK", name: "Weak Co", assetClass: "us-stock", coverage: "SUPPORTED" },
    ];
    const pulses: CheapPulseSnapshot[] = [
      buildCheapPulseSnapshot({ symbol: "STRONG", changePercent: 8 }),
      buildCheapPulseSnapshot({ symbol: "WEAK", changePercent: 0.5 }),
    ];
    const enrichSpy = vi.fn(async (candidates: CheapPulseSnapshot[]) => {
      return new Map(
        candidates.map((c) => [
          c.symbol,
          { momentumPercent: 5, momentumWindowTradingDays: 20, reasonCodes: [] },
        ]),
      );
    });

    await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => universe,
      fetchCheapPulse: async () => pulses,
      fetchEnrichment: enrichSpy,
    });

    expect(enrichSpy).toHaveBeenCalledTimes(1);
    const enrichedSymbols = enrichSpy.mock.calls[0][0].map((p) => p.symbol);
    expect(enrichedSymbols).toEqual(["STRONG"]);
  });

  it("8. Enrichment Freshness Gate — a rescan inside the 60-minute window with no reacceleration skips re-fetching and reuses the previous enrichment verbatim", async () => {
    const repository = createInMemoryMarketScannerRepository();
    const enrichSpy = vi.fn(async (pulses: CheapPulseSnapshot[]) => {
      return new Map(
        pulses.map((p) => [
          p.symbol,
          { momentumPercent: 5, momentumWindowTradingDays: 20, reasonCodes: [] },
        ]),
      );
    });

    const first = await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [buildCheapPulseSnapshot({ changePercent: 9 })],
      fetchEnrichment: enrichSpy,
    });
    expect(enrichSpy).toHaveBeenCalledTimes(1);
    expect(first.enrichmentComputedCount).toBe(1);

    // 20 minutes later — the next GLOBAL_MARKET_SCAN tick, well inside the
    // 60-minute freshness window, same real move.
    const second = await runMarketScanner({
      evaluatedAt: "2026-08-13T12:20:00.000Z",
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [
        buildCheapPulseSnapshot({ changePercent: 9, observedAt: "2026-08-13T12:20:00.000Z" }),
      ],
      fetchEnrichment: enrichSpy,
    });

    expect(enrichSpy).toHaveBeenCalledTimes(1); // NOT called again
    expect(second.enrichmentComputedCount).toBe(0);
    expect(second.candidates[0].enrichment).toEqual(first.candidates[0].enrichment);
    expect(second.enrichedCount).toBe(1); // still carries a real enrichment, just reused
  });

  it("9. Enrichment Freshness Gate — a rescan past 60 minutes re-fetches", async () => {
    const repository = createInMemoryMarketScannerRepository();
    const enrichSpy = vi.fn(async (pulses: CheapPulseSnapshot[]) => {
      return new Map(
        pulses.map((p) => [
          p.symbol,
          { momentumPercent: 5, momentumWindowTradingDays: 20, reasonCodes: [] },
        ]),
      );
    });

    await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [buildCheapPulseSnapshot({ changePercent: 9 })],
      fetchEnrichment: enrichSpy,
    });

    const later = await runMarketScanner({
      evaluatedAt: "2026-08-13T13:05:00.000Z", // 65 minutes later
      repository,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [
        buildCheapPulseSnapshot({ changePercent: 9, observedAt: "2026-08-13T13:05:00.000Z" }),
      ],
      fetchEnrichment: enrichSpy,
    });

    expect(enrichSpy).toHaveBeenCalledTimes(2);
    expect(later.enrichmentComputedCount).toBe(1);
  });

  it("7. degrades to a stateless, non-persisted run when previous state cannot load", async () => {
    const inner = createInMemoryMarketScannerRepository();
    const broken = {
      ...inner,
      listCandidates: async () => {
        throw new Error("table does not exist");
      },
    };
    const result = await runMarketScanner({
      evaluatedAt: SCANNER_FIXTURE_EVALUATED_AT,
      repository: broken,
      fetchUniverse: async () => [NVDA],
      fetchCheapPulse: async () => [buildCheapPulseSnapshot({ changePercent: 9 })],
    });
    expect(result.warnings).toContain("previous-state-unavailable");
    expect(result.candidates).toHaveLength(1); // detection still ran
  });
});
