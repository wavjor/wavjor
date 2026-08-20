import { describe, expect, it } from "vitest";
import { detectAnomalies } from "@/features/master-brain/market-intelligence/anomalies";
import type {
  MarketBreadth,
  SectorRotation,
  TrendStructure,
  VolatilityRegimeState,
} from "@/features/master-brain/market-intelligence/types";

const TREND_UP: TrendStructure = {
  shortTerm: { direction: "UP", returnPercent: 3, windowTradingDays: 10 },
  mediumTerm: { direction: "UP", returnPercent: 8, windowTradingDays: 60 },
  longTerm: { direction: "UP", returnPercent: 15, windowTradingDays: 180 },
  alignment: "FULL_AGREEMENT",
  strength: 75,
  maturity: "MID",
  acceleration: "STEADY",
  reasons: [],
};

const TREND_FLAT: TrendStructure = {
  ...TREND_UP,
  mediumTerm: { direction: "FLAT", returnPercent: 1, windowTradingDays: 60 },
};

const NARROW_BREADTH: MarketBreadth = {
  state: "NARROW_LEADERSHIP",
  participatingSectors: 2,
  totalSectorsCovered: 11,
  divergesFromIndex: true,
  reasons: [],
};

const HEALTHY_BREADTH: MarketBreadth = {
  ...NARROW_BREADTH,
  state: "BROAD_PARTICIPATION",
  participatingSectors: 9,
  divergesFromIndex: false,
};

function sectorRotationWith(
  entries: {
    sector: string;
    label: SectorRotation["sectors"][number]["label"];
    relativeReturnPercent: number | null;
  }[],
): SectorRotation {
  return {
    sectors: entries.map((e) => ({
      sector: e.sector,
      benchmarkSymbol: `X${e.sector.slice(0, 2).toUpperCase()}`,
      label: e.label,
      relativeReturnPercent: e.relativeReturnPercent,
      rank: null,
      previousLabel: null,
      rotated: false,
    })),
    leadershipConcentration:
      entries.filter((e) => e.label === "LEADING" || e.label === "IMPROVING").length >=
      Math.ceil(entries.length / 2)
        ? "BROAD"
        : "NARROW",
    reasons: [],
  };
}

const VOL_STABLE: VolatilityRegimeState = {
  band: "NORMAL",
  direction: "STABLE",
  shortWindowDailyVolPercent: 1,
  longWindowDailyVolPercent: 1,
  reasons: [],
};

describe("detectAnomalies — §4.11", () => {
  it("PRICE_UP_BREADTH_DOWN fires when the index is up but breadth is narrow/deteriorating", () => {
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "LEADING", relativeReturnPercent: 5 },
    ]);
    const anomalies = detectAnomalies(
      TREND_UP,
      NARROW_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_NARROW_UPTREND",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(anomalies.some((a) => a.type === "PRICE_UP_BREADTH_DOWN")).toBe(true);
  });

  it("does NOT fire PRICE_UP_BREADTH_DOWN when breadth is healthy", () => {
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "LEADING", relativeReturnPercent: 5 },
    ]);
    const anomalies = detectAnomalies(
      TREND_UP,
      HEALTHY_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_BROAD_UPTREND",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(anomalies.some((a) => a.type === "PRICE_UP_BREADTH_DOWN")).toBe(false);
  });

  it("VOLATILITY_UP_INDEX_FLAT fires when volatility expands while the index is flat", () => {
    const expandingVol: VolatilityRegimeState = { ...VOL_STABLE, direction: "EXPANDING" };
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "NEUTRAL", relativeReturnPercent: 0 },
    ]);
    const anomalies = detectAnomalies(
      TREND_FLAT,
      HEALTHY_BREADTH,
      expandingVol,
      rotation,
      "NEUTRAL_CONSOLIDATION",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(anomalies.some((a) => a.type === "VOLATILITY_UP_INDEX_FLAT")).toBe(true);
  });

  it("NARROW_LEADERSHIP_CONCENTRATION fires when very few sectors lead", () => {
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "LEADING", relativeReturnPercent: 6 },
      { sector: "Healthcare", label: "LAGGING", relativeReturnPercent: -4 },
      { sector: "Energy", label: "LAGGING", relativeReturnPercent: -5 },
    ]);
    const anomalies = detectAnomalies(
      TREND_UP,
      NARROW_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_NARROW_UPTREND",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(anomalies.some((a) => a.type === "NARROW_LEADERSHIP_CONCENTRATION")).toBe(true);
  });

  it("CROSS_SECTOR_DISPERSION_COLLAPSE fires when sector relative returns barely differ (correlation-spike proxy)", () => {
    const rotation = sectorRotationWith([
      { sector: "A", label: "NEUTRAL", relativeReturnPercent: 0.1 },
      { sector: "B", label: "NEUTRAL", relativeReturnPercent: 0.15 },
      { sector: "C", label: "NEUTRAL", relativeReturnPercent: 0.05 },
    ]);
    const anomalies = detectAnomalies(
      TREND_FLAT,
      HEALTHY_BREADTH,
      VOL_STABLE,
      rotation,
      "NEUTRAL_CONSOLIDATION",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(anomalies.some((a) => a.type === "CROSS_SECTOR_DISPERSION_COLLAPSE")).toBe(true);
  });

  it("REGIME_INCONSISTENT_WITH_STRUCTURE fires when regime looks healthy but breadth already diverges", () => {
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "LEADING", relativeReturnPercent: 5 },
    ]);
    const anomalies = detectAnomalies(
      TREND_UP,
      NARROW_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_BROAD_UPTREND",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(anomalies.some((a) => a.type === "REGIME_INCONSISTENT_WITH_STRUCTURE")).toBe(true);
  });

  it("tracks persistence: firstSeenAt carries forward, persistenceTicks increments, severity escalates to HIGH after repeated ticks", () => {
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "LEADING", relativeReturnPercent: 5 },
    ]);
    let anomalies = detectAnomalies(
      TREND_UP,
      NARROW_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_NARROW_UPTREND",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    const firstTick = anomalies.find((a) => a.type === "PRICE_UP_BREADTH_DOWN")!;
    expect(firstTick.persistenceTicks).toBe(1);
    expect(firstTick.firstSeenAt).toBe("2026-01-01T00:00:00.000Z");

    for (let i = 2; i <= 3; i += 1) {
      anomalies = detectAnomalies(
        TREND_UP,
        NARROW_BREADTH,
        VOL_STABLE,
        rotation,
        "RISK_ON_NARROW_UPTREND",
        "HIGH",
        anomalies,
        `2026-01-0${i}T00:00:00.000Z`,
      );
    }
    const thirdTick = anomalies.find((a) => a.type === "PRICE_UP_BREADTH_DOWN")!;
    expect(thirdTick.persistenceTicks).toBe(3);
    expect(thirdTick.firstSeenAt).toBe("2026-01-01T00:00:00.000Z");
    expect(thirdTick.latestSeenAt).toBe("2026-01-03T00:00:00.000Z");
    expect(thirdTick.severity).toBe("HIGH");
  });

  it("an anomaly that stops firing is simply absent from the next run's output (implicit resolution)", () => {
    const rotation = sectorRotationWith([
      { sector: "Technology", label: "LEADING", relativeReturnPercent: 5 },
    ]);
    const first = detectAnomalies(
      TREND_UP,
      NARROW_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_NARROW_UPTREND",
      "HIGH",
      [],
      "2026-01-01T00:00:00.000Z",
    );
    expect(first.some((a) => a.type === "PRICE_UP_BREADTH_DOWN")).toBe(true);

    const resolved = detectAnomalies(
      TREND_UP,
      HEALTHY_BREADTH,
      VOL_STABLE,
      rotation,
      "RISK_ON_BROAD_UPTREND",
      "HIGH",
      first,
      "2026-01-02T00:00:00.000Z",
    );
    expect(resolved.some((a) => a.type === "PRICE_UP_BREADTH_DOWN")).toBe(false);
  });
});
