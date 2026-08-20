import { describe, expect, it } from "vitest";
import { buildAssetState } from "@/features/master-brain/asset-intelligence/engine";
import type { AssetIntelligenceEngineInput } from "@/features/master-brain/asset-intelligence/engine";
import {
  breakdownCloses,
  breakoutConfirmedCloses,
  buildFinancialEvent,
  buildMinimalMarketState,
  flatRangingCloses,
  healthyUptrendCloses,
  insufficientHistoryCloses,
  pullbackInsideHealthyTrendCloses,
  strongFundamentals,
  weakFundamentals,
} from "@/features/master-brain/asset-intelligence/test-fixtures";

const NOW = "2025-06-01T00:00:00.000Z";

function baseInput(
  overrides: Partial<AssetIntelligenceEngineInput> = {},
): AssetIntelligenceEngineInput {
  return {
    now: NOW,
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

describe("buildAssetState — global-only boundary (§5.2)", () => {
  it("throws if a personal field is threaded into the raw input", () => {
    const tainted = { ...baseInput(), userId: "u1" } as unknown as AssetIntelligenceEngineInput;
    expect(() => buildAssetState(tainted)).toThrow(/forbidden personal field/);
  });

  it("the engine input type carries no per-user field at all — symbol only", () => {
    const state = buildAssetState(baseInput());
    expect(state.symbol).toBe("TEST");
    expect(state).not.toHaveProperty("userId");
  });
});

describe("buildAssetState — determinism (§5.28)", () => {
  it("identical input produces an identical stateHash", () => {
    const a = buildAssetState(baseInput());
    const b = buildAssetState(baseInput());
    expect(a.stateHash).toBe(b.stateHash);
  });

  it("input ordering (financialEvents array order) does not change stateHash", () => {
    const eventA = buildFinancialEvent({ id: "a", publishedAt: "2025-05-01T00:00:00.000Z" });
    const eventB = buildFinancialEvent({ id: "b", publishedAt: "2025-05-02T00:00:00.000Z" });
    const forward = buildAssetState(baseInput({ financialEvents: [eventA, eventB] }));
    const reversed = buildAssetState(baseInput({ financialEvents: [eventB, eventA] }));
    expect(forward.stateHash).toBe(reversed.stateHash);
  });

  it("timestamp-only difference (different `now`, identical underlying data) does not change stateHash", () => {
    const a = buildAssetState(baseInput({ now: "2025-06-01T00:00:00.000Z" }));
    const b = buildAssetState(baseInput({ now: "2025-06-01T04:00:00.000Z" }));
    expect(a.stateHash).toBe(b.stateHash);
  });

  it("same symbol computed twice from the same inputs is the same state regardless of caller identity — no per-user parameter exists on the engine input", () => {
    const first = buildAssetState(baseInput());
    const second = buildAssetState(baseInput());
    expect(first).toEqual(second);
  });
});

describe("buildAssetState — structural direction and archetype materiality (§5.17/§5.28)", () => {
  it("a breakout-confirmed run differs materially from a healthy-uptrend baseline run", () => {
    const baseline = buildAssetState(baseInput({ assetCloses: healthyUptrendCloses() }));
    const confirmed = buildAssetState(
      baseInput({ assetCloses: breakoutConfirmedCloses(), previous: baseline }),
    );
    expect(confirmed.priceStructure.structuralEvent).toBe("BREAKOUT_CONFIRMED");
    expect(confirmed.stateHash).not.toBe(baseline.stateHash);
  });

  it("a pullback inside a healthy trend is classified SHORT_TERM_COUNTERTREND / PULLBACK, distinct from full trend continuation", () => {
    const state = buildAssetState(baseInput({ assetCloses: pullbackInsideHealthyTrendCloses() }));
    expect(state.trendDNA.alignment).toBe("SHORT_TERM_COUNTERTREND");
    expect(state.setupArchetype.label).toBe("PULLBACK");
  });

  it("a breakdown run is classified BREAKDOWN with a real structural reference", () => {
    const state = buildAssetState(baseInput({ assetCloses: breakdownCloses() }));
    expect(state.priceStructure.structuralEvent).toBe("BREAKDOWN");
    expect(state.setupArchetype.label).toBe("BREAKDOWN");
  });
});

describe("buildAssetState — volume and fundamentals stay honestly missing, never neutral/zero (§5.7/§5.11/§5.28)", () => {
  it("volumeIntelligence is always INSUFFICIENT_DATA — no historical volume series exists in this app", () => {
    const state = buildAssetState(baseInput());
    expect(state.volumeIntelligence.state).toBe("INSUFFICIENT_DATA");
  });

  it("missing fundamentals produce INSUFFICIENT_DATA health/direction, never a fabricated neutral reading", () => {
    const state = buildAssetState(baseInput({ fundamentals: null }));
    expect(state.fundamentalThesis.health).toBe("INSUFFICIENT_DATA");
    expect(state.fundamentalThesis.direction).toBe("INSUFFICIENT_DATA");
    expect(state.fundamentalThesis.observations).toEqual({
      profitMargin: null,
      revenueGrowth: null,
      roe: null,
      debtToEquity: null,
    });
  });

  it("insufficient asset price history produces INSUFFICIENT_DATA trend alignment and UNRELIABLE reliability", () => {
    const state = buildAssetState(baseInput({ assetCloses: insufficientHistoryCloses() }));
    expect(state.trendDNA.alignment).toBe("INSUFFICIENT_DATA");
    expect(state.reliability.band).toBe("UNRELIABLE");
  });
});

describe("buildAssetState — MarketState dependency degradation (§5.26/§5.28)", () => {
  it("missing MarketState degrades reliability with MISSING_INPUT and yields UNKNOWN sector fit — never a fabricated healthy market context", () => {
    const state = buildAssetState(baseInput({ marketState: null }));
    expect(state.reliability.degradedBy).toContain("MISSING_INPUT");
    expect(state.sectorThemeAlignment.fit).toBe("UNKNOWN");
  });

  it("stale MarketState degrades reliability with STALE_INPUT", () => {
    const stale = buildMinimalMarketState({
      freshness: {
        evaluatedAt: NOW,
        latestObservationAt: NOW,
        ageMinutes: 5000,
        expectedCadenceMinutes: null,
        state: "STALE",
        dataAvailability: "AVAILABLE",
        reasons: [],
      },
    });
    const state = buildAssetState(baseInput({ marketState: stale }));
    expect(state.reliability.degradedBy).toContain("STALE_INPUT");
  });

  it("an unreliable MarketState (LOW/UNRELIABLE band) degrades AssetState reliability with PARTIAL_PROVIDER_AVAILABILITY", () => {
    const unreliable = buildMinimalMarketState({
      reliability: { band: "LOW", degradedBy: ["MISSING_INPUT"] },
    });
    const state = buildAssetState(baseInput({ marketState: unreliable }));
    expect(state.reliability.degradedBy).toContain("PARTIAL_PROVIDER_AVAILABILITY");
  });

  it("sector/theme alignment consumes the MarketState sector-rotation entry matching this asset's own sector", () => {
    const marketState = buildMinimalMarketState({
      sectorRotation: {
        sectors: [
          {
            sector: "Technology",
            benchmarkSymbol: "XLK",
            label: "LEADING",
            relativeReturnPercent: 5,
            rank: 1,
            previousLabel: null,
            rotated: false,
          },
        ],
        leadershipConcentration: "BROAD",
        reasons: [],
      },
    });
    const state = buildAssetState(
      baseInput({
        marketState,
        assetCloses: healthyUptrendCloses(),
        fundamentals: strongFundamentals(),
      }),
    );
    expect(state.sectorThemeAlignment.sector).toBe("Technology");
    expect(state.sectorThemeAlignment.sectorRotationLabel).toBe("LEADING");
  });
});

describe("buildAssetState — conflicts stay visible, never averaged away (§5.15/§5.28)", () => {
  it("a strong-price/weak-fundamentals mismatch produces a visible STRUCTURE_VS_FUNDAMENTALS conflict, not a blended score", () => {
    const state = buildAssetState(
      baseInput({ assetCloses: healthyUptrendCloses(), fundamentals: weakFundamentals() }),
    );
    expect(state.fundamentalThesis.relationToSetup).toBe("CONTRADICTORY");
    expect(state.conflicts.some((c) => c.type === "STRUCTURE_VS_FUNDAMENTALS")).toBe(true);
  });
});

describe("buildAssetState — counterfactual is genuine disconfirming evidence, not a bare negation (§5.14/§5.28)", () => {
  it("a breakout-confirmed state's counterfactual conditions are drawn from other dimensions (relative strength / fundamentals), not merely 'not confirmed'", () => {
    const state = buildAssetState(baseInput({ assetCloses: breakoutConfirmedCloses() }));
    expect(state.setupArchetype.label).toBe("BREAKOUT_CONFIRMED");
    const dimensions = new Set(state.counterfactual.invalidatingConditions.map((c) => c.dimension));
    expect(dimensions.size).toBeGreaterThan(0);
    expect(dimensions.has("relativeStrength") || dimensions.has("fundamentalThesis")).toBe(true);
  });
});

describe("buildAssetState — evidence-family independence (§5.28)", () => {
  it("evidence entries span multiple distinct information families, never one family standing in for several", () => {
    const state = buildAssetState(baseInput());
    const families = new Set(state.evidence.map((e) => e.informationFamily));
    expect(families.size).toBeGreaterThan(3);
  });
});

describe("buildAssetState — memory and material-change wiring (§5.16/§5.17)", () => {
  it("consuming a previous AssetState populates memory with real previous-run facts, not nulls", () => {
    const first = buildAssetState(baseInput({ assetCloses: healthyUptrendCloses() }));
    const second = buildAssetState(
      baseInput({ assetCloses: healthyUptrendCloses(), previous: first }),
    );
    expect(second.memory.previousArchetype).toBe(first.setupArchetype.label);
    expect(second.memory.previousTrendAlignment).toBe(first.trendDNA.alignment);
  });

  it("no previous state yields honest first-evaluation memory (nulls, zero transitions)", () => {
    const state = buildAssetState(baseInput({ previous: null }));
    expect(state.memory.previousArchetype).toBeNull();
    expect(state.memory.archetypeTransitionCount).toBe(0);
  });
});
