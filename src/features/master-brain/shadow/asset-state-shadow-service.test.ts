import { describe, expect, it } from "vitest";
import { runShadowAssetStateGeneration } from "@/features/master-brain/shadow/asset-state-shadow-service";
import { createInMemoryShadowAssetStateRepository } from "@/features/master-brain/shadow/asset-state-repository";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import {
  breakoutConfirmedCloses,
  buildMinimalMarketState,
  flatRangingCloses,
  healthyUptrendCloses,
  strongFundamentals,
} from "@/features/master-brain/asset-intelligence/test-fixtures";

function buildInput(
  symbol: string,
  overrides: Partial<AssetIntelligenceEngineInput> = {},
): AssetIntelligenceEngineInput {
  return {
    now: "2026-08-20T12:00:00.000Z",
    symbol,
    assetCloses: healthyUptrendCloses(),
    indexSymbol: "SPX",
    marketBenchmarkCloses: flatRangingCloses(),
    sectorBenchmarkCloses: null,
    marketState: buildMinimalMarketState(),
    fundamentals: strongFundamentals(),
    financialEvents: [],
    previous: null,
    ...overrides,
  };
}

describe("runShadowAssetStateGeneration", () => {
  it("processes a batch of real inputs and persists current state per symbol", async () => {
    const repository = createInMemoryShadowAssetStateRepository();
    const result = await runShadowAssetStateGeneration({
      inputs: [buildInput("AAPL"), buildInput("MSFT")],
      evaluatedAt: "2026-08-20T12:00:00.000Z",
      repository,
    });

    expect(result.attempted).toBe(2);
    expect(result.produced).toBe(2);
    expect(result.processed).toBe(2);
    expect(result.failures).toBe(0);
    expect((await repository.getLatest("AAPL"))?.state.symbol).toBe("AAPL");
    expect((await repository.getLatest("MSFT"))?.state.symbol).toBe("MSFT");
  });

  it("the first-ever evaluation for a symbol is processed but never appended as a material history event (creation, not a transition)", async () => {
    const repository = createInMemoryShadowAssetStateRepository();
    const result = await runShadowAssetStateGeneration({
      inputs: [buildInput("AAPL")],
      evaluatedAt: "2026-08-20T12:00:00.000Z",
      repository,
    });

    expect(result.materialTransitions).toBe(0);
    expect(result.nonMaterialEvaluations).toBe(1);
    expect(await repository.listHistoryForSymbol("AAPL")).toEqual([]);
  });

  it("a material transition on a later run appends exactly one history event", async () => {
    const repository = createInMemoryShadowAssetStateRepository();
    await runShadowAssetStateGeneration({
      inputs: [buildInput("AAPL", { assetCloses: flatRangingCloses() })],
      evaluatedAt: "2026-08-20T12:00:00.000Z",
      repository,
    });

    const second = await runShadowAssetStateGeneration({
      inputs: [buildInput("AAPL", { assetCloses: breakoutConfirmedCloses() })],
      evaluatedAt: "2026-08-20T12:05:00.000Z",
      repository,
    });

    expect(second.materialTransitions).toBe(1);
    const history = await repository.listHistoryForSymbol("AAPL");
    expect(history).toHaveLength(1);
    expect(history[0].reasonCodes).toContain("asset:archetype-transition");
  });

  it("one symbol's engine failure is isolated — the rest of the batch still processes", async () => {
    const repository = createInMemoryShadowAssetStateRepository();
    // A forbidden personal field forces `assertNoPersonalFields()` to throw
    // inside `buildAssetState()` — a real, deterministic engine failure to
    // prove isolation, not a contrived crash.
    const broken = {
      ...buildInput("BROKEN"),
      userId: "u1",
    } as unknown as AssetIntelligenceEngineInput;

    const result = await runShadowAssetStateGeneration({
      inputs: [broken, buildInput("AAPL")],
      evaluatedAt: "2026-08-20T12:00:00.000Z",
      repository,
    });

    expect(result.engineFailures).toBe(1);
    expect(result.processed).toBe(1);
    expect((await repository.getLatest("AAPL"))?.state.symbol).toBe("AAPL");
  });
});
