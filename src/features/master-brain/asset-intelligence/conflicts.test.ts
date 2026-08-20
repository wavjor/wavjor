import { describe, expect, it } from "vitest";
import { computeAssetConflicts } from "@/features/master-brain/asset-intelligence/conflicts";
import type {
  FundamentalThesis,
  MomentumQuality,
  PriceStructure,
  SectorThemeAlignment,
  SetupArchetype,
  TrendDNA,
} from "@/features/master-brain/asset-intelligence/types";

const NOW = "2026-01-01T00:00:00.000Z";

function baseTrendDNA(overrides: Partial<TrendDNA> = {}): TrendDNA {
  return {
    shortTerm: { direction: "UP", returnPercent: 5, windowTradingDays: 10 },
    mediumTerm: { direction: "UP", returnPercent: 10, windowTradingDays: 60 },
    longTerm: { direction: "UP", returnPercent: 20, windowTradingDays: 180 },
    alignment: "FULL_AGREEMENT",
    strength: 60,
    maturity: "MID",
    acceleration: "STEADY",
    persistenceTicks: 1,
    reasons: [],
    ...overrides,
  };
}

function baseMomentum(overrides: Partial<MomentumQuality> = {}): MomentumQuality {
  return {
    state: "HEALTHY",
    direction: "UP",
    persistenceTicks: 1,
    acceleration: "STEADY",
    rsi14: 55,
    exhaustionSignal: false,
    reasons: [],
    ...overrides,
  };
}

function basePriceStructure(overrides: Partial<PriceStructure> = {}): PriceStructure {
  return {
    swingStructure: "HIGHER_HIGH_HIGHER_LOW",
    rangeBehavior: "TRENDING",
    structuralEvent: "NONE",
    extensionFromReferencePercent: null,
    reasons: [],
    ...overrides,
  };
}

function baseFundamentalThesis(overrides: Partial<FundamentalThesis> = {}): FundamentalThesis {
  return {
    direction: "STABLE",
    health: "MODERATE",
    relationToSetup: "NEUTRAL",
    observations: { profitMargin: null, revenueGrowth: null, roe: null, debtToEquity: null },
    reasons: [],
    ...overrides,
  };
}

function baseSectorThemeAlignment(
  overrides: Partial<SectorThemeAlignment> = {},
): SectorThemeAlignment {
  return {
    sector: "Technology",
    sectorRotationLabel: "NEUTRAL",
    fit: "NEUTRAL",
    reasons: [],
    ...overrides,
  };
}

function baseArchetype(overrides: Partial<SetupArchetype> = {}): SetupArchetype {
  return { label: "TREND_CONTINUATION", confidence: "MODERATE", reasons: [], ...overrides };
}

function baseInput(
  overrides: {
    trendDNA?: Partial<TrendDNA>;
    momentumQuality?: Partial<MomentumQuality>;
    priceStructure?: Partial<PriceStructure>;
    fundamentalThesis?: Partial<FundamentalThesis>;
    sectorThemeAlignment?: Partial<SectorThemeAlignment>;
    setupArchetype?: Partial<SetupArchetype>;
    reliability?: { band: "HIGH" | "MODERATE" | "LOW" | "UNRELIABLE"; degradedBy: never[] };
  } = {},
) {
  return {
    trendDNA: baseTrendDNA(overrides.trendDNA),
    priceStructure: basePriceStructure(overrides.priceStructure),
    momentumQuality: baseMomentum(overrides.momentumQuality),
    fundamentalThesis: baseFundamentalThesis(overrides.fundamentalThesis),
    sectorThemeAlignment: baseSectorThemeAlignment(overrides.sectorThemeAlignment),
    setupArchetype: baseArchetype(overrides.setupArchetype),
    reliability: overrides.reliability ?? { band: "MODERATE" as const, degradedBy: [] },
  };
}

describe("computeAssetConflicts — MOMENTUM_VS_TREND is direction-aware (real-data bug fix, Phase 5.1)", () => {
  it("a confirmed DOWNTREND with DETERIORATING momentum is REINFORCING evidence, never a conflict", () => {
    const input = baseInput({
      trendDNA: {
        shortTerm: { direction: "DOWN", returnPercent: -5, windowTradingDays: 10 },
        mediumTerm: { direction: "DOWN", returnPercent: -10, windowTradingDays: 60 },
        longTerm: { direction: "DOWN", returnPercent: -20, windowTradingDays: 180 },
        alignment: "FULL_AGREEMENT",
      },
      momentumQuality: { direction: "DOWN", state: "DETERIORATING" },
    });
    const conflicts = computeAssetConflicts(input, [], NOW);
    expect(conflicts.some((c) => c.type === "MOMENTUM_VS_TREND")).toBe(false);
  });

  it("a confirmed UPTREND with DETERIORATING momentum IS a genuine conflict (weakening bullish momentum)", () => {
    const input = baseInput({
      trendDNA: { alignment: "FULL_AGREEMENT" },
      momentumQuality: { direction: "UP", state: "DETERIORATING" },
    });
    const conflicts = computeAssetConflicts(input, [], NOW);
    expect(conflicts.some((c) => c.type === "MOMENTUM_VS_TREND")).toBe(true);
  });

  it("a confirmed DOWNTREND with IMPROVING momentum IS a genuine conflict (weakening bearish momentum, early reversal signal)", () => {
    const input = baseInput({
      trendDNA: {
        shortTerm: { direction: "DOWN", returnPercent: -5, windowTradingDays: 10 },
        mediumTerm: { direction: "DOWN", returnPercent: -10, windowTradingDays: 60 },
        longTerm: { direction: "DOWN", returnPercent: -20, windowTradingDays: 180 },
        alignment: "FULL_AGREEMENT",
      },
      momentumQuality: { direction: "DOWN", state: "IMPROVING" },
    });
    const conflicts = computeAssetConflicts(input, [], NOW);
    expect(conflicts.some((c) => c.type === "MOMENTUM_VS_TREND")).toBe(true);
  });

  it("a confirmed UPTREND with IMPROVING momentum is reinforcing, never a conflict", () => {
    const input = baseInput({
      trendDNA: { alignment: "FULL_AGREEMENT" },
      momentumQuality: { direction: "UP", state: "IMPROVING" },
    });
    const conflicts = computeAssetConflicts(input, [], NOW);
    expect(conflicts.some((c) => c.type === "MOMENTUM_VS_TREND")).toBe(false);
  });

  it("EXHAUSTED momentum is a tension regardless of trend direction", () => {
    const bullish = computeAssetConflicts(
      baseInput({
        trendDNA: { alignment: "FULL_AGREEMENT" },
        momentumQuality: { direction: "UP", state: "EXHAUSTED" },
      }),
      [],
      NOW,
    );
    expect(bullish.some((c) => c.type === "MOMENTUM_VS_TREND" && c.severity === "HIGH")).toBe(true);

    const bearish = computeAssetConflicts(
      baseInput({
        trendDNA: {
          shortTerm: { direction: "DOWN", returnPercent: -5, windowTradingDays: 10 },
          mediumTerm: { direction: "DOWN", returnPercent: -10, windowTradingDays: 60 },
          longTerm: { direction: "DOWN", returnPercent: -20, windowTradingDays: 180 },
          alignment: "FULL_AGREEMENT",
        },
        momentumQuality: { direction: "DOWN", state: "EXHAUSTED" },
      }),
      [],
      NOW,
    );
    expect(bearish.some((c) => c.type === "MOMENTUM_VS_TREND" && c.severity === "HIGH")).toBe(true);
  });
});

describe("computeAssetConflicts — other conflict types and persistence", () => {
  it("detects ASSET_VS_SECTOR when the sector fit is a genuine tension", () => {
    const conflicts = computeAssetConflicts(
      baseInput({ sectorThemeAlignment: { fit: "STRONG_ASSET_WEAK_SECTOR" } }),
      [],
      NOW,
    );
    expect(conflicts.some((c) => c.type === "ASSET_VS_SECTOR")).toBe(true);
  });

  it("detects STRUCTURE_VS_FUNDAMENTALS when the fundamental thesis contradicts the setup", () => {
    const conflicts = computeAssetConflicts(
      baseInput({ fundamentalThesis: { relationToSetup: "CONTRADICTORY" } }),
      [],
      NOW,
    );
    expect(conflicts.some((c) => c.type === "STRUCTURE_VS_FUNDAMENTALS")).toBe(true);
  });

  it("carries persistence forward for a conflict that remains active across ticks", () => {
    const first = computeAssetConflicts(
      baseInput({ sectorThemeAlignment: { fit: "STRONG_ASSET_WEAK_SECTOR" } }),
      [],
      NOW,
    );
    const second = computeAssetConflicts(
      baseInput({ sectorThemeAlignment: { fit: "STRONG_ASSET_WEAK_SECTOR" } }),
      first,
      "2026-01-01T00:20:00.000Z",
    );
    const entry = second.find((c) => c.type === "ASSET_VS_SECTOR");
    expect(entry?.persistenceTicks).toBe(2);
    expect(entry?.firstSeenAt).toBe(NOW);
  });

  it("a conflict that stops being detected does not persist into the next result", () => {
    const first = computeAssetConflicts(
      baseInput({ sectorThemeAlignment: { fit: "STRONG_ASSET_WEAK_SECTOR" } }),
      [],
      NOW,
    );
    const second = computeAssetConflicts(baseInput(), first, "2026-01-01T00:20:00.000Z");
    expect(second).toEqual([]);
  });
});
