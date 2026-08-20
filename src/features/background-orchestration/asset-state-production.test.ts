import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  healthyUptrendCloses,
  flatRangingCloses,
} from "@/features/master-brain/asset-intelligence/test-fixtures";

const closesFixture = healthyUptrendCloses();
const indexClosesFixture = flatRangingCloses();

vi.mock("@/lib/market-data", () => ({
  getHistoricalPricesForSymbol: vi.fn(async () => closesFixture),
  getHistoricalPricesForIndex: vi.fn(async () => indexClosesFixture),
  getCompanyFundamentals: vi.fn(async () => null),
  resolveCategory: vi.fn(() => "us-stock"),
}));

vi.mock("@/features/feature-flags/service", () => ({
  isFeatureFlagEnabled: vi.fn(async () => false),
}));

vi.mock("@/features/background-orchestration/asset-state-universe", () => ({
  resolveAssetStateUniverse: vi.fn(async () => ({
    symbols: ["AAPL", "MSFT"],
    eligibleBeforeCap: 2,
    excludedByCap: 0,
  })),
}));

vi.mock("@/features/background-orchestration/market-state-production", () => ({
  getGlobalSectorObservations: vi.fn(async () => []),
}));

const saveMock = vi.fn(async () => ({ applied: true }));
const getLatestMock = vi.fn(async () => null);
vi.mock("@/features/master-brain/shadow/asset-state-supabase-repository", () => ({
  createSupabaseShadowAssetStateRepository: () => ({
    getLatest: getLatestMock,
    listLatestForSymbols: vi.fn(async () => new Map()),
    save: saveMock,
    appendHistoryEvent: vi.fn(async () => {}),
    listHistoryForSymbol: vi.fn(async () => []),
  }),
}));

vi.mock("@/features/master-brain/shadow/market-state-supabase-repository", () => ({
  createSupabaseShadowMarketStateRepository: () => ({
    getLatest: vi.fn(async () => null),
    save: vi.fn(async () => ({ applied: true })),
    appendHistoryEvent: vi.fn(async () => {}),
    listHistory: vi.fn(async () => []),
  }),
}));

/** Fresh module import per test, mirroring `market-state-production.test.ts`'s own established pattern. */
async function freshImport() {
  vi.resetModules();
  const marketData = await import("@/lib/market-data");
  const featureFlags = await import("@/features/feature-flags/service");
  const universe = await import("@/features/background-orchestration/asset-state-universe");
  const production = await import("@/features/background-orchestration/asset-state-production");
  return {
    getHistoricalPricesForSymbol: marketData.getHistoricalPricesForSymbol,
    isFeatureFlagEnabled: featureFlags.isFeatureFlagEnabled,
    resolveAssetStateUniverse: universe.resolveAssetStateUniverse,
    resolveShadowAssetStateGenerationForProduction:
      production.resolveShadowAssetStateGenerationForProduction,
  };
}

describe("resolveShadowAssetStateGenerationForProduction — flag gate (§9)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveMock.mockClear();
    getLatestMock.mockClear();
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns undefined when the flag is off, and never resolves the universe or fetches symbol history", async () => {
    const {
      isFeatureFlagEnabled,
      resolveAssetStateUniverse,
      getHistoricalPricesForSymbol,
      resolveShadowAssetStateGenerationForProduction,
    } = await freshImport();
    vi.mocked(isFeatureFlagEnabled).mockResolvedValue(false);

    const hook = await resolveShadowAssetStateGenerationForProduction({} as never);
    expect(hook).toBeUndefined();
    expect(resolveAssetStateUniverse).not.toHaveBeenCalled();
    expect(getHistoricalPricesForSymbol).not.toHaveBeenCalled();
  });

  it("when enabled, builds and persists AssetState for every universe symbol via the injected repository", async () => {
    const { isFeatureFlagEnabled, resolveShadowAssetStateGenerationForProduction } =
      await freshImport();
    vi.mocked(isFeatureFlagEnabled).mockResolvedValue(true);

    const hook = await resolveShadowAssetStateGenerationForProduction({} as never);
    expect(hook).toBeDefined();

    const result = await hook!({ now: "2026-01-02T00:00:00.000Z" });
    expect(result.attempted).toBe(2);
    expect(result.produced).toBe(2);
    expect(saveMock).toHaveBeenCalledTimes(2);
    expect(result.universeEligibleBeforeCap).toBe(2);
    expect(result.universeExcludedByCap).toBe(0);
  });

  it("provider load is bounded to exactly one history fetch per universe symbol — never more, never O(users)", async () => {
    const {
      isFeatureFlagEnabled,
      getHistoricalPricesForSymbol,
      resolveShadowAssetStateGenerationForProduction,
    } = await freshImport();
    vi.mocked(isFeatureFlagEnabled).mockResolvedValue(true);

    const hook = await resolveShadowAssetStateGenerationForProduction({} as never);
    await hook!({ now: "2026-01-02T00:00:00.000Z" });

    // Universe is mocked to exactly 2 symbols — one history fetch each,
    // never a second fetch per symbol, never scaled by a user count.
    expect(vi.mocked(getHistoricalPricesForSymbol).mock.calls.length).toBe(2);
  });
});

describe("resolveShadowAssetStateGenerationForProduction — no LLM calls (§5.20 boundary preserved)", () => {
  it("asset-state-production.ts and asset-state-universe.ts import no AI provider / OpenAI", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files = [
      join(
        process.cwd(),
        "src",
        "features",
        "background-orchestration",
        "asset-state-production.ts",
      ),
      join(process.cwd(), "src", "features", "background-orchestration", "asset-state-universe.ts"),
    ];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content.includes("@/features/ai-analysis")).toBe(false);
      expect(content.includes("openai")).toBe(false);
      expect(content.includes("OpenAI")).toBe(false);
    }
  });
});
