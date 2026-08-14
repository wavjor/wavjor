import { describe, expect, it } from "vitest";
import { computeAssetClassExposure } from "@/features/portfolio-intelligence/exposure";

describe("computeAssetClassExposure", () => {
  it("aggregates weight and count by real assetType", () => {
    const result = computeAssetClassExposure([
      { assetType: "equity", weightPercent: 40 },
      { assetType: "equity", weightPercent: 20 },
      { assetType: "crypto", weightPercent: 30 },
      { assetType: "cash", weightPercent: 10 },
    ]);
    expect(result.assetClass).toEqual([
      { assetType: "equity", weightPercent: 60, holdingCount: 2 },
      { assetType: "crypto", weightPercent: 30, holdingCount: 1 },
      { assetType: "cash", weightPercent: 10, holdingCount: 1 },
    ]);
  });

  it("sector status is always UNKNOWN — no real sector metadata exists to fabricate one from", () => {
    const result = computeAssetClassExposure([{ assetType: "equity", weightPercent: 100 }]);
    expect(result.sectorStatus).toBe("UNKNOWN");
  });

  it("an empty portfolio returns an empty asset-class list, never a divide-by-zero artifact", () => {
    expect(computeAssetClassExposure([]).assetClass).toEqual([]);
  });
});
