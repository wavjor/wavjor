import { describe, expect, it } from "vitest";
import { buildAssetState } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import {
  buildFinancialEvent,
  buildMinimalMarketState,
  flatRangingCloses,
  healthyUptrendCloses,
  strongFundamentals,
} from "@/features/master-brain/asset-intelligence/test-fixtures";

function baseInput(
  overrides: Partial<AssetIntelligenceEngineInput> = {},
): AssetIntelligenceEngineInput {
  return {
    now: "2025-06-01T00:00:00.000Z",
    symbol: "TEST",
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

describe("computeAssetStateHash (§5.25)", () => {
  it("excludes evaluatedAt — two runs differing only in `now` hash identically", () => {
    const a = buildAssetState(baseInput({ now: "2025-06-01T00:00:00.000Z" }));
    const b = buildAssetState(baseInput({ now: "2025-06-02T00:00:00.000Z" }));
    expect(a.stateHash).toBe(b.stateHash);
  });

  it("excludes catalyst ordering — two runs with the same catalysts in a different array order hash identically", () => {
    const eventA = buildFinancialEvent({ id: "a" });
    const eventB = buildFinancialEvent({ id: "b" });
    const forward = buildAssetState(baseInput({ financialEvents: [eventA, eventB] }));
    const reversed = buildAssetState(baseInput({ financialEvents: [eventB, eventA] }));
    expect(forward.stateHash).toBe(reversed.stateHash);
  });

  it("a materially different symbol's data produces a different hash", () => {
    const uptrend = buildAssetState(baseInput());
    const flat = buildAssetState(baseInput({ assetCloses: flatRangingCloses() }));
    expect(uptrend.stateHash).not.toBe(flat.stateHash);
  });

  it("hash equality is NOT the materiality policy — this module only proves semantic-field equality, `asset-state-material-change.ts` owns materiality", () => {
    const a = buildAssetState(baseInput());
    const b = buildAssetState(baseInput());
    // Same hash does not imply the two states are the same OBJECT reference,
    // nor does this test file make any materiality claim — it only proves
    // the hash reflects semantic fields, which `asset-state-material-change.
    // test.ts` then builds real materiality assertions on top of.
    expect(a.stateHash).toBe(b.stateHash);
    expect(a).not.toBe(b);
  });
});
