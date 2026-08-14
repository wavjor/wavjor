import { describe, expect, it } from "vitest";
import { horizonWeightFor, isCriticalFamilyForHorizon } from "@/features/evidence-engine/horizon-weights";

describe("horizonWeightFor", () => {
  it("weights PRICE_MOMENTUM higher for SWING than for LONG_TERM", () => {
    expect(horizonWeightFor("PRICE_MOMENTUM", "SWING")).toBeGreaterThan(
      horizonWeightFor("PRICE_MOMENTUM", "LONG_TERM"),
    );
  });

  it("weights FUNDAMENTAL higher for LONG_TERM than for SWING", () => {
    expect(horizonWeightFor("FUNDAMENTAL", "LONG_TERM")).toBeGreaterThan(
      horizonWeightFor("FUNDAMENTAL", "SWING"),
    );
  });

  it("never fully zeroes out a family at any horizon — every family still participates", () => {
    for (const horizon of ["SWING", "MEDIUM_TERM", "LONG_TERM", "UNKNOWN"] as const) {
      expect(horizonWeightFor("MACRO", horizon)).toBeGreaterThan(0);
      expect(horizonWeightFor("PRICE_MOMENTUM", horizon)).toBeGreaterThan(0);
    }
  });

  it("defaults to a neutral weight for UNKNOWN horizon", () => {
    expect(horizonWeightFor("PRICE_MOMENTUM", "UNKNOWN")).toBe(1);
    expect(horizonWeightFor("FUNDAMENTAL", "UNKNOWN")).toBe(1);
  });
});

describe("isCriticalFamilyForHorizon", () => {
  it("makes PRICE_MOMENTUM/VOLUME_LIQUIDITY/RELATIVE_STRENGTH critical for SWING", () => {
    expect(isCriticalFamilyForHorizon("PRICE_MOMENTUM", "SWING")).toBe(true);
    expect(isCriticalFamilyForHorizon("VOLUME_LIQUIDITY", "SWING")).toBe(true);
    expect(isCriticalFamilyForHorizon("RELATIVE_STRENGTH", "SWING")).toBe(true);
  });

  it("makes FUNDAMENTAL/MACRO/SECTOR_PEER critical for LONG_TERM but not SWING", () => {
    expect(isCriticalFamilyForHorizon("FUNDAMENTAL", "LONG_TERM")).toBe(true);
    expect(isCriticalFamilyForHorizon("FUNDAMENTAL", "SWING")).toBe(false);
  });

  it("makes NEWS_CATALYST critical at every horizon — a confirmed catalyst always matters", () => {
    for (const horizon of ["SWING", "MEDIUM_TERM", "LONG_TERM", "UNKNOWN"] as const) {
      expect(isCriticalFamilyForHorizon("NEWS_CATALYST", horizon)).toBe(true);
    }
  });

  it("never makes PORTFOLIO_PERSONAL or HISTORICAL_BEHAVIOR critical for SWING", () => {
    expect(isCriticalFamilyForHorizon("PORTFOLIO_PERSONAL", "SWING")).toBe(false);
    expect(isCriticalFamilyForHorizon("HISTORICAL_BEHAVIOR", "SWING")).toBe(false);
  });
});
