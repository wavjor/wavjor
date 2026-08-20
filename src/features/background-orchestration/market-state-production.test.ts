import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SECTOR_BENCHMARK_CATALOG } from "@/features/sector-intelligence/catalog";

vi.mock("@/lib/market-data", () => ({
  getHistoricalPricesForSymbol: vi.fn(async () => [
    { date: "2026-01-01", price: 100 },
    { date: "2026-01-02", price: 101 },
  ]),
  getHistoricalPricesForIndex: vi.fn(async () => [
    { date: "2026-01-01", price: 4000 },
    { date: "2026-01-02", price: 4010 },
  ]),
}));

vi.mock("@/features/feature-flags/service", () => ({
  isFeatureFlagEnabled: vi.fn(async () => false),
}));

const saveMock = vi.fn(async () => ({ applied: true }));
vi.mock("@/features/master-brain/shadow/market-state-supabase-repository", () => ({
  createSupabaseShadowMarketStateRepository: () => ({
    getLatest: vi.fn(async () => null),
    save: saveMock,
    appendHistoryEvent: vi.fn(async () => {}),
    listHistory: vi.fn(async () => []),
  }),
}));

/** Fresh module import per test — `market-state-production.ts`'s module-level sector-observation cache must never leak state between test cases, mirroring `market-regime/live.test.ts`'s own established pattern for the exact same kind of module-level TTL cache. */
async function freshImport() {
  vi.resetModules();
  const marketData = await import("@/lib/market-data");
  const featureFlags = await import("@/features/feature-flags/service");
  const production = await import("@/features/background-orchestration/market-state-production");
  return {
    getHistoricalPricesForSymbol: marketData.getHistoricalPricesForSymbol,
    getHistoricalPricesForIndex: marketData.getHistoricalPricesForIndex,
    isFeatureFlagEnabled: featureFlags.isFeatureFlagEnabled,
    getGlobalSectorObservations: production.getGlobalSectorObservations,
    resolveShadowMarketStateGenerationForProduction:
      production.resolveShadowMarketStateGenerationForProduction,
  };
}

describe("resolveShadowMarketStateGenerationForProduction — flag gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveMock.mockClear();
  });

  it("returns undefined when the flag is off, and never fetches index data", async () => {
    const {
      isFeatureFlagEnabled,
      getHistoricalPricesForIndex,
      resolveShadowMarketStateGenerationForProduction,
    } = await freshImport();
    vi.mocked(isFeatureFlagEnabled).mockResolvedValue(false);

    const hook = await resolveShadowMarketStateGenerationForProduction({} as never);
    expect(hook).toBeUndefined();
    expect(getHistoricalPricesForIndex).not.toHaveBeenCalled();
  });

  it("when enabled, builds and persists a real MarketState via the injected repository", async () => {
    const { isFeatureFlagEnabled, resolveShadowMarketStateGenerationForProduction } =
      await freshImport();
    vi.mocked(isFeatureFlagEnabled).mockResolvedValue(true);

    const hook = await resolveShadowMarketStateGenerationForProduction({} as never);
    expect(hook).toBeDefined();

    const result = await hook!({ now: "2026-01-02T00:00:00.000Z" });
    expect(result.attempted).toBe(1);
    expect(result.produced).toBe(true);
    expect(saveMock).toHaveBeenCalledTimes(1);
  });
});

describe("getGlobalSectorObservations — bounded, cached, global fetch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("fetches exactly the fixed, deduplicated catalog universe — never more", async () => {
    const { getGlobalSectorObservations } = await freshImport();
    const uniqueSymbols = new Set(SECTOR_BENCHMARK_CATALOG.map((c) => c.benchmarkSymbol));

    const histories = await getGlobalSectorObservations();
    // The definitive, mock-invocation-count-independent invariant: the
    // returned batch is exactly the deduplicated catalog universe, one
    // entry per unique benchmark symbol, never more.
    expect(histories).toHaveLength(uniqueSymbols.size);
    expect(new Set(histories.map((h) => h.benchmarkSymbol))).toEqual(uniqueSymbols);
  });

  it("a second call within the TTL is served from cache — zero additional provider calls", async () => {
    const { getHistoricalPricesForSymbol, getGlobalSectorObservations } = await freshImport();

    await getGlobalSectorObservations();
    const callsAfterFirst = vi.mocked(getHistoricalPricesForSymbol).mock.calls.length;
    await getGlobalSectorObservations();
    expect(vi.mocked(getHistoricalPricesForSymbol).mock.calls.length).toBe(callsAfterFirst);
  });

  it("a call after the TTL expires triggers a fresh, bounded fetch again — never unbounded growth", async () => {
    const { getHistoricalPricesForSymbol, getGlobalSectorObservations } = await freshImport();
    const uniqueSymbols = new Set(SECTOR_BENCHMARK_CATALOG.map((c) => c.benchmarkSymbol));

    const first = await getGlobalSectorObservations();
    const callsAfterFirst = vi.mocked(getHistoricalPricesForSymbol).mock.calls.length;
    expect(callsAfterFirst).toBeGreaterThan(0);

    vi.setSystemTime(new Date("2026-01-01T00:11:00.000Z")); // past the 600s TTL
    const second = await getGlobalSectorObservations();

    // A real fetch happened again (more calls than after the first round)...
    expect(vi.mocked(getHistoricalPricesForSymbol).mock.calls.length).toBeGreaterThan(
      callsAfterFirst,
    );
    // ...but the result is still bounded to exactly the fixed catalog —
    // expiry never compounds into fetching more than the universe.
    expect(first).toHaveLength(uniqueSymbols.size);
    expect(second).toHaveLength(uniqueSymbols.size);
  });

  it("a partial sector failure (empty history) degrades that sector gracefully, never throws", async () => {
    const { getHistoricalPricesForSymbol, getGlobalSectorObservations } = await freshImport();
    vi.mocked(getHistoricalPricesForSymbol).mockImplementation(async (symbol: string) =>
      symbol === "XLK" ? [] : [{ date: "2026-01-01", price: 100 }],
    );

    const histories = await getGlobalSectorObservations();
    const tech = histories.find((h) => h.benchmarkSymbol === "XLK");
    expect(tech?.closes).toEqual([]);
    expect(histories.every((h) => Array.isArray(h.closes))).toBe(true);
  });
});
