import { describe, expect, it } from "vitest";
import { buildMarketState } from "@/features/master-brain/market-intelligence/engine";
import {
  BREADTH_DIVERGENCE_FIXTURE,
  CONFLICTING_EVIDENCE_FIXTURE,
  COUNTERFACTUAL_INVALIDATION_FIXTURE,
  EARLY_DETERIORATION_FIXTURE,
  HEALTHY_BROAD_UPTREND_FIXTURE,
  NARROW_LATE_STAGE_RALLY_FIXTURE,
  RISK_OFF_FIXTURE,
  SECTOR_ROTATION_FIXTURE,
  SIMULATED_DEGRADED_INPUT_FIXTURE,
  STALE_PARTIAL_INPUT_FIXTURE,
  STRESS_FIXTURE,
  VOLATILITY_COMPRESSION_FIXTURE,
  VOLATILITY_EXPANSION_FIXTURE,
} from "@/features/master-brain/market-intelligence/test-fixtures";

describe("buildMarketState — §4.2 global-only contract", () => {
  it("throws when the raw input carries a forbidden personal field, at any nesting depth", () => {
    const poisoned = {
      ...HEALTHY_BROAD_UPTREND_FIXTURE,
      previous: { userId: "u1" } as never,
    };
    expect(() => buildMarketState(poisoned)).toThrow(/forbidden personal field/);
  });

  it("never produces a state whose keys include userId/holdings/cash at any depth", () => {
    const state = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const serialized = JSON.stringify(state);
    expect(serialized).not.toContain("userId");
    expect(serialized).not.toContain("holdings");
    expect(serialized).not.toContain("cash");
  });
});

describe("buildMarketState — determinism", () => {
  it("produces byte-identical output for identical inputs", () => {
    const a = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const b = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    expect(a).toEqual(b);
    expect(a.stateHash).toBe(b.stateHash);
  });

  it("sector input ordering does not change the semantic state (stateHash unchanged when sectorHistories is reversed)", () => {
    const forward = buildMarketState(SECTOR_ROTATION_FIXTURE);
    const reversed = buildMarketState({
      ...SECTOR_ROTATION_FIXTURE,
      sectorHistories: [...SECTOR_ROTATION_FIXTURE.sectorHistories].reverse(),
    });
    expect(reversed.stateHash).toBe(forward.stateHash);
    expect(reversed.sectorRotation.sectors).toEqual(forward.sectorRotation.sectors);
  });

  it("a timestamp-only difference (same evaluatedAt-driving data, evaluated a moment later) does not change stateHash", () => {
    const a = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const b = buildMarketState({
      ...HEALTHY_BROAD_UPTREND_FIXTURE,
      now: "2026-08-01T00:00:00.000Z",
    });
    // Same underlying closes, only `now`/evaluatedAt differs — freshness/point/version change, semantic identity must not.
    expect(b.stateHash).toBe(a.stateHash);
  });
});

describe("buildMarketState — trend structure (§4.3)", () => {
  it("healthy broad uptrend: full multi-timeframe agreement, not a naive average", () => {
    const state = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    expect(state.trendStructure.shortTerm.direction).toBe("UP");
    expect(state.trendStructure.mediumTerm.direction).toBe("UP");
    expect(state.trendStructure.longTerm.direction).toBe("UP");
    expect(state.trendStructure.alignment).toBe("FULL_AGREEMENT");
  });

  it("a short-term rally inside a deteriorating long-term structure is distinguishable from a healthy uptrend", () => {
    const rally = buildMarketState(NARROW_LATE_STAGE_RALLY_FIXTURE);
    const healthy = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    expect(rally.trendStructure.alignment).not.toBe("FULL_AGREEMENT");
    expect(rally.trendStructure.longTerm.direction).toBe("DOWN");
    expect(rally.regime.label).not.toBe(healthy.regime.label);
  });
});

describe("buildMarketState — volatility regime (§4.5)", () => {
  it("a sharp recent whipsaw classifies STRESS", () => {
    const state = buildMarketState(STRESS_FIXTURE);
    expect(state.volatilityRegime.band).toBe("STRESS");
  });

  it("compression is detected when the recent window is calmer than the longer window", () => {
    const state = buildMarketState(VOLATILITY_COMPRESSION_FIXTURE);
    expect(state.volatilityRegime.direction).toBe("COMPRESSING");
  });

  it("expansion is detected when the recent window is more volatile than the longer window", () => {
    const state = buildMarketState(VOLATILITY_EXPANSION_FIXTURE);
    expect(state.volatilityRegime.direction).toBe("EXPANDING");
  });
});

describe("buildMarketState — breadth (§4.4)", () => {
  it("detects divergence between a rising headline index and narrowing sector participation", () => {
    const state = buildMarketState(BREADTH_DIVERGENCE_FIXTURE);
    expect(state.trendStructure.mediumTerm.direction).toBe("UP");
    expect(state.breadth.divergesFromIndex).toBe(true);
  });

  it("insufficient data is honest when no sector history is available", () => {
    const state = buildMarketState(SIMULATED_DEGRADED_INPUT_FIXTURE);
    expect(state.breadth.state).toBe("INSUFFICIENT_DATA");
  });
});

describe("buildMarketState — sector rotation (§4.8) determinism", () => {
  it("assigns a deterministic rank/label to every covered sector regardless of catalog order", () => {
    const state = buildMarketState(SECTOR_ROTATION_FIXTURE);
    const technology = state.sectorRotation.sectors.find((s) => s.sector === "Technology");
    expect(technology?.label).toBe("LEADING");
    const utilities = state.sectorRotation.sectors.find((s) => s.sector === "Utilities");
    expect(utilities?.label).toBe("LAGGING");
    // Sorted for determinism regardless of catalog/input order.
    const sectorNames = state.sectorRotation.sectors.map((s) => s.sector);
    expect(sectorNames).toEqual([...sectorNames].sort());
  });
});

describe("buildMarketState — risk appetite / regime (§4.6/§4.9)", () => {
  it("classifies a genuine risk-off environment without ever emitting a BUY/SELL instruction", () => {
    const state = buildMarketState(RISK_OFF_FIXTURE);
    expect(state.riskAppetite.state).toBe("RISK_OFF");
    expect(state.regime.label).toBe("RISK_OFF_DETERIORATION");
    const serialized = JSON.stringify(state).toUpperCase();
    expect(serialized).not.toMatch(/"BUY"|"SELL"|"STRONG_BUY"|"STRONG_SELL"/);
  });

  it("preserves every component dimension on the state — never collapses to one opaque score", () => {
    const state = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    expect(state.trendStructure).toBeDefined();
    expect(state.breadth).toBeDefined();
    expect(state.volatilityRegime).toBeDefined();
    expect(state.riskAppetite).toBeDefined();
    expect(state.sectorRotation).toBeDefined();
    expect(typeof state.regime.label).toBe("string");
  });
});

describe("buildMarketState — regime transitions & memory (§4.10/§4.14)", () => {
  it("a meaningful regime transition is recorded with from/to/detectedAt, and memory tracks duration/transition count", () => {
    const first = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const second = buildMarketState({ ...RISK_OFF_FIXTURE, previous: first });

    expect(second.regimeTransition.occurred).toBe(true);
    expect(second.regimeTransition.from).toBe(first.regime.label);
    expect(second.regimeTransition.to).toBe(second.regime.label);
    expect(second.regimeTransition.detectedAt).toBe(second.version.evaluatedAt);
    expect(second.memory.previousRegimeLabel).toBe(first.regime.label);
    expect(second.memory.transitionCount).toBe(1);
    expect(second.regime.persistenceTicks).toBe(1);

    const third = buildMarketState({
      ...RISK_OFF_FIXTURE,
      previous: second,
      now: "2026-09-01T00:00:00.000Z",
    });
    expect(third.regimeTransition.occurred).toBe(false);
    expect(third.regime.persistenceTicks).toBe(2);
    expect(third.memory.transitionCount).toBe(1);
  });

  it("a volatility STRESS transition is material", async () => {
    const { evaluateMarketStateMaterialChange } =
      await import("@/features/master-brain/market-intelligence/market-state-material-change");
    const calm = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const stressed = buildMarketState({ ...STRESS_FIXTURE, previous: calm });
    const evaluation = evaluateMarketStateMaterialChange(calm, stressed);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("market:volatility-stress-transition");
  });
});

describe("buildMarketState — counterfactual (§4.12)", () => {
  it("counterfactual conditions for RISK_OFF_DETERIORATION come from a different dimension than risk appetite itself", () => {
    const state = buildMarketState(RISK_OFF_FIXTURE);
    expect(state.regime.label).toBe("RISK_OFF_DETERIORATION");
    const dimensions = state.counterfactual.invalidatingConditions.map((c) => c.dimension);
    expect(dimensions).not.toContain("riskAppetite" as never);
    expect(dimensions.length).toBeGreaterThan(0);
  });

  it("detects early disconfirming signs already present in the same evaluation (PARTIAL_SIGNS), not just a static label", () => {
    const state = buildMarketState(COUNTERFACTUAL_INVALIDATION_FIXTURE);
    expect(state.regime.label).toBe("RISK_OFF_DETERIORATION");
    expect(state.counterfactual.status).not.toBe("NONE_OBSERVED");
  });
});

describe("buildMarketState — reliability / freshness (§4.13)", () => {
  it("stale/partial inputs reduce reliability rather than being silently treated as healthy", () => {
    const fresh = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const stalePartial = buildMarketState(STALE_PARTIAL_INPUT_FIXTURE);
    expect(stalePartial.freshness.state).toBe("STALE");
    expect(stalePartial.reliability.band).not.toBe("HIGH");
    expect(fresh.reliability.degradedBy.length).toBeLessThanOrEqual(
      stalePartial.reliability.degradedBy.length,
    );
  });

  it("contradictory evidence (broad-looking breadth alongside elevated volatility) is preserved, never averaged away", () => {
    const state = buildMarketState(CONFLICTING_EVIDENCE_FIXTURE);
    expect(
      state.breadth.state === "BROAD_PARTICIPATION" || state.breadth.state === "IMPROVING",
    ).toBe(true);
    expect(state.volatilityRegime.band === "HIGH" || state.volatilityRegime.band === "STRESS").toBe(
      true,
    );
    expect(state.reliability.degradedBy).toContain("CONFLICTING_EVIDENCE");
  });

  it("empty/simulated-degraded input degrades honestly to UNRELIABLE rather than guessing a regime", () => {
    const state = buildMarketState(SIMULATED_DEGRADED_INPUT_FIXTURE);
    expect(state.trendStructure.alignment).toBe("INSUFFICIENT_DATA");
    expect(state.regime.label).toBe("INSUFFICIENT_DATA");
    expect(state.reliability.band).toBe("UNRELIABLE");
    expect(state.provenance).toBe("FALLBACK");
  });
});

describe("buildMarketState — early deterioration fixture sanity", () => {
  it("short/medium term already rolling over while long-term is still positive is expressible", () => {
    const state = buildMarketState(EARLY_DETERIORATION_FIXTURE);
    expect(state.trendStructure.longTerm.direction).toBe("UP");
    expect(state.trendStructure.shortTerm.direction).not.toBe("UP");
  });
});
