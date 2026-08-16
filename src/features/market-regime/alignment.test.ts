import { describe, expect, it } from "vitest";
import { resolveRegimeAlignment } from "@/features/market-regime/alignment";
import type { MarketRegimeClassification } from "@/features/market-regime/types";

function regime(overrides: Partial<MarketRegimeClassification> = {}): MarketRegimeClassification {
  return {
    trend: "TREND_UP",
    volatility: "NORMAL_VOL",
    indexSymbol: "SPX",
    windowTradingDays: 60,
    totalReturnPercent: 8,
    dailyVolatilityPercent: 1,
    ...overrides,
  };
}

describe("resolveRegimeAlignment", () => {
  it("REGIME_UNKNOWN when no regime is available at all -- never a fabricated classification", () => {
    expect(resolveRegimeAlignment("POSITIVE", null)).toBe("REGIME_UNKNOWN");
  });

  it("REGIME_NEUTRAL when the broad market is range-bound, regardless of the situation's own direction", () => {
    expect(resolveRegimeAlignment("POSITIVE", regime({ trend: "RANGE" }))).toBe("REGIME_NEUTRAL");
    expect(resolveRegimeAlignment("NEGATIVE", regime({ trend: "RANGE" }))).toBe("REGIME_NEUTRAL");
  });

  it("ALIGNED_WITH_REGIME when a POSITIVE situation coincides with an uptrend", () => {
    expect(resolveRegimeAlignment("POSITIVE", regime({ trend: "TREND_UP" }))).toBe("ALIGNED_WITH_REGIME");
  });

  it("ALIGNED_WITH_REGIME when a NEGATIVE situation coincides with a downtrend", () => {
    expect(resolveRegimeAlignment("NEGATIVE", regime({ trend: "TREND_DOWN" }))).toBe("ALIGNED_WITH_REGIME");
  });

  it("CONTRARY_TO_REGIME when a POSITIVE situation fights a downtrend", () => {
    expect(resolveRegimeAlignment("POSITIVE", regime({ trend: "TREND_DOWN" }))).toBe("CONTRARY_TO_REGIME");
  });

  it("CONTRARY_TO_REGIME when a NEGATIVE situation fights an uptrend", () => {
    expect(resolveRegimeAlignment("NEGATIVE", regime({ trend: "TREND_UP" }))).toBe("CONTRARY_TO_REGIME");
  });

  it("REGIME_UNKNOWN for a MIXED or UNKNOWN situation direction -- never guesses which side of the regime it's on", () => {
    expect(resolveRegimeAlignment("MIXED", regime({ trend: "TREND_UP" }))).toBe("REGIME_UNKNOWN");
    expect(resolveRegimeAlignment("UNKNOWN", regime({ trend: "TREND_UP" }))).toBe("REGIME_UNKNOWN");
  });
});
