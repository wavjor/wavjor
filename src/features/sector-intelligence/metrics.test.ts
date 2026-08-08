import { describe, expect, it } from "vitest";
import {
  ALIGNED_BAND_PERCENT,
  classifySectorMove,
  MATERIAL_MOVE_THRESHOLD_PERCENT,
} from "@/features/sector-intelligence/metrics";

describe("classifySectorMove", () => {
  it("classifies COMPANY_SPECIFIC: asset materially down, sector tracked the market", () => {
    const result = classifySectorMove({
      assetReturn: -8,
      assetVsSectorRelative: -7, // asset fell far more than its sector
      sectorVsMarketRelative: 0.2, // sector itself was roughly in line with the market
    });
    expect(result.classification).toBe("COMPANY_SPECIFIC");
    expect(result.reasons).toContain("asset-diverged-from-sector");
    expect(result.reasons).toContain("sector-tracked-market");
  });

  it("classifies SECTOR_ALIGNED: asset moved with its sector, sector diverged from the market", () => {
    const result = classifySectorMove({
      assetReturn: -6,
      assetVsSectorRelative: 0.3, // asset tracked its sector closely
      sectorVsMarketRelative: -5, // but the whole sector diverged from the broad market
    });
    expect(result.classification).toBe("SECTOR_ALIGNED");
  });

  it("classifies MARKET_ALIGNED: asset, sector, and market all moved together", () => {
    const result = classifySectorMove({
      assetReturn: 5,
      assetVsSectorRelative: 0.1,
      sectorVsMarketRelative: 0.2,
    });
    expect(result.classification).toBe("MARKET_ALIGNED");
  });

  it("classifies MIXED: asset diverged from its sector AND the sector diverged from the market", () => {
    const result = classifySectorMove({
      assetReturn: 6,
      assetVsSectorRelative: 4,
      sectorVsMarketRelative: -3,
    });
    expect(result.classification).toBe("MIXED");
  });

  it("classifies UNKNOWN when any required input is missing — never a partial guess", () => {
    expect(
      classifySectorMove({ assetReturn: null, assetVsSectorRelative: 2, sectorVsMarketRelative: 1 })
        .classification,
    ).toBe("UNKNOWN");
    expect(
      classifySectorMove({ assetReturn: 5, assetVsSectorRelative: null, sectorVsMarketRelative: 1 })
        .classification,
    ).toBe("UNKNOWN");
    expect(
      classifySectorMove({ assetReturn: 5, assetVsSectorRelative: 2, sectorVsMarketRelative: null })
        .classification,
    ).toBe("UNKNOWN");
  });

  it("classifies UNKNOWN when the asset's own move isn't material enough to attribute", () => {
    const result = classifySectorMove({
      assetReturn: 0.5,
      assetVsSectorRelative: 3,
      sectorVsMarketRelative: 3,
    });
    expect(result.classification).toBe("UNKNOWN");
    expect(result.reasons).toEqual(["asset-move-not-material"]);
  });

  it("treats the materiality threshold as inclusive — exactly at the threshold already counts as material", () => {
    const result = classifySectorMove({
      assetReturn: MATERIAL_MOVE_THRESHOLD_PERCENT,
      assetVsSectorRelative: 5,
      sectorVsMarketRelative: 0,
    });
    expect(result.classification).toBe("COMPANY_SPECIFIC");
  });

  it("treats a move just below the materiality threshold as not yet material", () => {
    const result = classifySectorMove({
      assetReturn: MATERIAL_MOVE_THRESHOLD_PERCENT - 0.01,
      assetVsSectorRelative: 5,
      sectorVsMarketRelative: 0,
    });
    expect(result.classification).toBe("UNKNOWN");
  });

  it("treats the aligned band as inclusive — exactly at the band counts as tracked, not diverged", () => {
    const result = classifySectorMove({
      assetReturn: 10,
      assetVsSectorRelative: ALIGNED_BAND_PERCENT,
      sectorVsMarketRelative: ALIGNED_BAND_PERCENT,
    });
    expect(result.classification).toBe("MARKET_ALIGNED");
  });

  it("is symmetric for negative relative returns (divergence is measured by magnitude)", () => {
    const positive = classifySectorMove({
      assetReturn: 8,
      assetVsSectorRelative: 5,
      sectorVsMarketRelative: 0,
    });
    const negative = classifySectorMove({
      assetReturn: -8,
      assetVsSectorRelative: -5,
      sectorVsMarketRelative: 0,
    });
    expect(positive.classification).toBe(negative.classification);
    expect(positive.classification).toBe("COMPANY_SPECIFIC");
  });

  it("is deterministic — the same input always produces the same result", () => {
    const input = { assetReturn: -8, assetVsSectorRelative: -7, sectorVsMarketRelative: 0.2 };
    expect(classifySectorMove(input)).toEqual(classifySectorMove(input));
  });
});
