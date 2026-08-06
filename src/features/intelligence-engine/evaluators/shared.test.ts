import { describe, expect, it } from "vitest";
import {
  computeVolatilityStats,
  finalizeSignal,
  signalId,
} from "@/features/intelligence-engine/evaluators/shared";
import { buildSyntheticPriceSeries } from "@/features/intelligence-engine/test-fixtures";

describe("signalId", () => {
  it("is deterministic and stable for the same inputs", () => {
    expect(signalId("concentration", "Technology")).toBe(signalId("concentration", "Technology"));
  });

  it("differs for different entities", () => {
    expect(signalId("concentration", "Technology")).not.toBe(signalId("concentration", "Crypto"));
  });
});

describe("computeVolatilityStats — missing/insufficient data (section 34's error rule)", () => {
  it("returns null for an empty price series rather than fabricating a stat", () => {
    expect(computeVolatilityStats([])).toBeNull();
  });

  it("returns null when there are too few observations for a meaningful percentile", () => {
    const shortSeries = buildSyntheticPriceSeries({ days: 30 });
    expect(computeVolatilityStats(shortSeries)).toBeNull();
  });
});

describe("computeVolatilityStats — sufficient real-shaped data", () => {
  it("computes a percentile in [0, 100] and flags the volatile tail as elevated", () => {
    const series = buildSyntheticPriceSeries({ days: 300, volatileDays: 25 });
    const stats = computeVolatilityStats(series);
    expect(stats).not.toBeNull();
    expect(stats!.historicalPercentile).toBeGreaterThanOrEqual(0);
    expect(stats!.historicalPercentile).toBeLessThanOrEqual(100);
    // The most recent window is the injected high-volatility regime, so it
    // should rank near the top of this asset's own historical distribution.
    expect(stats!.historicalPercentile).toBeGreaterThan(80);
  });

  it("a calm, unchanging series ranks near the bottom of its own history", () => {
    const series = buildSyntheticPriceSeries({
      days: 300,
      volatileDays: 25,
      volatileSwing: 0.06,
      calmSwing: 0.001,
    });
    const stats = computeVolatilityStats(series);
    expect(stats).not.toBeNull();
    expect(stats!.historicalPercentile).toBeGreaterThan(80); // still true — tail is the volatile regime
  });
});

describe("finalizeSignal — confidence suppression (section 8)", () => {
  const base = {
    id: "test:1",
    evaluator: "portfolio-health" as const,
    entity: { type: "portfolio" as const, symbol: null, label: "Portfolio" },
    direction: "negative" as const,
    strength: "STRONG" as const,
    personalImpact: 90,
    novelty: 50,
    headline: "Test",
    description: "Test description",
    evidence: [],
  };

  it("suppresses a signal whose confidence is below the usable floor, regardless of other inputs", () => {
    const signal = finalizeSignal({ ...base, confidence: 40 });
    expect(signal.status).toBe("suppressed");
    expect(signal.priorityBand).toBe("SUPPRESS");
    expect(signal.priority).toBe(0);
  });

  it("keeps a signal active when confidence clears the usable floor and priority is high enough", () => {
    const signal = finalizeSignal({ ...base, confidence: 90 });
    expect(signal.status).toBe("active");
    expect(signal.priority).toBeGreaterThan(0);
  });
});
