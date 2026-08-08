import { describe, expect, it } from "vitest";
import {
  classifyInflationTrend,
  classifyRateTrend,
  classifyYieldCurveRegime,
  computeYoyChange,
  findObservationByDate,
  INFLATION_TREND_STABLE_BAND,
  latestAndPrevious,
  RATE_TREND_STABLE_BAND,
  round2,
  subtractMonths,
  YIELD_CURVE_FLAT_BAND,
} from "@/features/macro-intelligence/metrics";
import type { FredObservation } from "@/features/macro-intelligence/fred-adapter";

function obs(date: string, value: number): FredObservation {
  return { date, value };
}

describe("round2", () => {
  it("rounds to 2 decimal places", () => {
    expect(round2(3.14159)).toBe(3.14);
    expect(round2(3.14666)).toBe(3.15);
    expect(round2(-1.006)).toBe(-1.01);
  });
});

describe("latestAndPrevious", () => {
  it("returns the last two ascending observations", () => {
    const observations = [obs("2026-01-01", 1), obs("2026-02-01", 2), obs("2026-03-01", 3)];
    expect(latestAndPrevious(observations)).toEqual({
      latest: obs("2026-03-01", 3),
      previous: obs("2026-02-01", 2),
    });
  });

  it("returns previous: null with a single observation", () => {
    const observations = [obs("2026-01-01", 1)];
    expect(latestAndPrevious(observations)).toEqual({
      latest: obs("2026-01-01", 1),
      previous: null,
    });
  });

  it("returns null for an empty series — missing stays missing", () => {
    expect(latestAndPrevious([])).toBeNull();
  });
});

describe("findObservationByDate", () => {
  it("finds an exact date match", () => {
    const observations = [obs("2026-01-01", 1), obs("2026-02-01", 2)];
    expect(findObservationByDate(observations, "2026-02-01")).toEqual(obs("2026-02-01", 2));
  });

  it("returns null when the date isn't present", () => {
    expect(findObservationByDate([obs("2026-01-01", 1)], "2026-06-01")).toBeNull();
  });
});

describe("subtractMonths", () => {
  it("subtracts whole months within the same year", () => {
    expect(subtractMonths("2026-07-01", 3)).toBe("2026-04-01");
  });

  it("rolls over a year boundary", () => {
    expect(subtractMonths("2026-02-01", 3)).toBe("2025-11-01");
  });

  it("subtracts a full 12 months", () => {
    expect(subtractMonths("2026-07-01", 12)).toBe("2025-07-01");
  });
});

describe("computeYoyChange", () => {
  it("computes a positive year-over-year percent change", () => {
    const observations = [obs("2025-07-01", 100), obs("2026-07-01", 103)];
    expect(computeYoyChange(observations, "2026-07-01")).toBeCloseTo(3, 5);
  });

  it("computes a negative year-over-year percent change", () => {
    const observations = [obs("2025-07-01", 100), obs("2026-07-01", 97)];
    expect(computeYoyChange(observations, "2026-07-01")).toBeCloseTo(-3, 5);
  });

  it("returns null when the anchor date is missing", () => {
    const observations = [obs("2025-07-01", 100)];
    expect(computeYoyChange(observations, "2026-07-01")).toBeNull();
  });

  it("returns null when the 12-months-prior observation is missing — never a guessed base", () => {
    const observations = [obs("2026-07-01", 103)];
    expect(computeYoyChange(observations, "2026-07-01")).toBeNull();
  });

  it("returns null rather than dividing by a zero prior value", () => {
    const observations = [obs("2025-07-01", 0), obs("2026-07-01", 103)];
    expect(computeYoyChange(observations, "2026-07-01")).toBeNull();
  });
});

describe("classifyRateTrend", () => {
  it("classifies RISING above the stable band", () => {
    expect(classifyRateTrend(RATE_TREND_STABLE_BAND + 0.01)).toBe("RISING");
  });

  it("classifies FALLING below the stable band", () => {
    expect(classifyRateTrend(-RATE_TREND_STABLE_BAND - 0.01)).toBe("FALLING");
  });

  it("classifies STABLE within the band, including exactly zero", () => {
    expect(classifyRateTrend(0)).toBe("STABLE");
    expect(classifyRateTrend(RATE_TREND_STABLE_BAND)).toBe("STABLE");
    expect(classifyRateTrend(-RATE_TREND_STABLE_BAND)).toBe("STABLE");
  });
});

describe("classifyInflationTrend", () => {
  it("classifies ACCELERATING when YoY inflation rose past the band", () => {
    expect(classifyInflationTrend(3.2, 2.9)).toBe("ACCELERATING");
  });

  it("classifies DECELERATING when YoY inflation fell past the band", () => {
    expect(classifyInflationTrend(2.7, 3.0)).toBe("DECELERATING");
  });

  it("classifies STABLE within the band", () => {
    expect(classifyInflationTrend(3.0, 3.0)).toBe("STABLE");
    expect(classifyInflationTrend(3.0 + INFLATION_TREND_STABLE_BAND / 2, 3.0)).toBe("STABLE");
  });
});

describe("classifyYieldCurveRegime", () => {
  it("classifies INVERTED for a negative spread", () => {
    expect(classifyYieldCurveRegime(-0.1)).toBe("INVERTED");
  });

  it("classifies FLAT for a small non-negative spread", () => {
    expect(classifyYieldCurveRegime(0)).toBe("FLAT");
    expect(classifyYieldCurveRegime(YIELD_CURVE_FLAT_BAND - 0.01)).toBe("FLAT");
  });

  it("classifies NORMAL once the spread clears the flat band", () => {
    expect(classifyYieldCurveRegime(YIELD_CURVE_FLAT_BAND)).toBe("NORMAL");
    expect(classifyYieldCurveRegime(1.2)).toBe("NORMAL");
  });
});
