import { describe, expect, it } from "vitest";
import { buildAssetState } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import { evaluateAssetStateMaterialChange } from "@/features/master-brain/asset-intelligence/asset-state-material-change";
import {
  breakoutConfirmedCloses,
  buildFinancialEvent,
  buildMinimalMarketState,
  flatRangingCloses,
  healthyUptrendCloses,
  strongFundamentals,
  weakFundamentals,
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

describe("evaluateAssetStateMaterialChange (§5.17/§5.28)", () => {
  it("the very first evaluation is never material — creation, not a transition", () => {
    const first = buildAssetState(baseInput());
    const evaluation = evaluateAssetStateMaterialChange(null, first);
    expect(evaluation.changed).toBe(false);
    expect(evaluation.material).toBe(false);
    expect(evaluation.reasonCodes).toEqual(["initial-state"]);
  });

  it("evaluation != material transition — a timestamp-only re-run with identical underlying data is non-material", () => {
    const first = buildAssetState(baseInput({ now: "2025-06-01T00:00:00.000Z" }));
    const second = buildAssetState(baseInput({ now: "2025-06-01T04:00:00.000Z" }));
    const evaluation = evaluateAssetStateMaterialChange(first, second);
    expect(evaluation.changed).toBe(false);
    expect(evaluation.material).toBe(false);
  });

  it("an archetype transition is material", () => {
    const first = buildAssetState(baseInput({ assetCloses: flatRangingCloses() }));
    const second = buildAssetState(
      baseInput({ assetCloses: breakoutConfirmedCloses(), previous: first }),
    );
    expect(first.setupArchetype.label).not.toBe(second.setupArchetype.label);
    const evaluation = evaluateAssetStateMaterialChange(first, second);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("asset:archetype-transition");
  });

  it("a fundamental-thesis health change (contradictory conflict emerging) is material", () => {
    const first = buildAssetState(baseInput({ fundamentals: strongFundamentals() }));
    const second = buildAssetState(
      baseInput({ fundamentals: weakFundamentals(), previous: first }),
    );
    const evaluation = evaluateAssetStateMaterialChange(first, second);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("asset:fundamental-thesis-changed");
  });

  it("a new evidentiary catalyst emerging is material", () => {
    const first = buildAssetState(baseInput({ financialEvents: [] }));
    const event = buildFinancialEvent({ id: "earnings-1", affectedAssets: ["TEST"] });
    const second = buildAssetState(baseInput({ financialEvents: [event], previous: first }));
    const evaluation = evaluateAssetStateMaterialChange(first, second);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("asset:catalyst-set-changed");
  });

  it("reliability crossing the action-relevant boundary (MODERATE -> LOW as inputs go missing) is material", () => {
    const first = buildAssetState(
      baseInput({ marketState: buildMinimalMarketState(), fundamentals: strongFundamentals() }),
    );
    expect(first.reliability.band).toBe("MODERATE");
    const second = buildAssetState(
      baseInput({ marketState: null, fundamentals: null, previous: first }),
    );
    expect(second.reliability.band).toBe("LOW");
    const evaluation = evaluateAssetStateMaterialChange(first, second);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("asset:reliability-boundary-crossed");
  });
});
