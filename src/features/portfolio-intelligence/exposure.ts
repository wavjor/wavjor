import type { PortfolioAssetType } from "@/lib/mock-portfolio-data";

/**
 * Portfolio Intelligence V1 — asset-class exposure is REAL (every holding
 * already carries `assetType`), so it's computed honestly here. Sector/
 * industry exposure is deliberately NOT computed: no holding in this
 * codebase carries real sector/industry metadata today (`PortfolioHolding`
 * has no such field) — inventing one would violate "never fabricate
 * evidence." `sectorExposure` stays `UNKNOWN` rather than a guessed
 * classification (8.5's own instruction: "use trustworthy existing
 * metadata").
 */

export type AssetClassExposure = {
  assetType: PortfolioAssetType;
  weightPercent: number;
  holdingCount: number;
};

export type PortfolioExposure = {
  assetClass: AssetClassExposure[];
  sectorStatus: "UNKNOWN"; // no real sector metadata exists yet — see module doc comment
};

export function computeAssetClassExposure(
  holdings: { assetType: PortfolioAssetType; weightPercent: number }[],
): PortfolioExposure {
  const byType = new Map<PortfolioAssetType, { weightPercent: number; holdingCount: number }>();
  for (const holding of holdings) {
    const existing = byType.get(holding.assetType) ?? { weightPercent: 0, holdingCount: 0 };
    byType.set(holding.assetType, {
      weightPercent: existing.weightPercent + holding.weightPercent,
      holdingCount: existing.holdingCount + 1,
    });
  }
  const assetClass = Array.from(byType.entries())
    .map(([assetType, agg]) => ({
      assetType,
      weightPercent: Math.round(agg.weightPercent * 100) / 100,
      holdingCount: agg.holdingCount,
    }))
    .sort((a, b) => b.weightPercent - a.weightPercent);

  return { assetClass, sectorStatus: "UNKNOWN" };
}
