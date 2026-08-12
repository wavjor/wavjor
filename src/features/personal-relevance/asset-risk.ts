import type { PortfolioAssetType } from "@/lib/mock-portfolio-data";

/**
 * Market Intelligence V2 Phase 5 — a small, explicit asset-class risk tier
 * table, deliberately separate from any market-truth computation (Signal
 * Engine / Cause Attribution never read this; this module exists purely to
 * feed `classifier.ts`'s risk-alignment check).
 */
export type AssetRiskTier = "LOW" | "MEDIUM" | "HIGH";

const ASSET_TYPE_RISK_TIER: Record<PortfolioAssetType, AssetRiskTier> = {
  cash: "LOW",
  equity: "MEDIUM",
  commodity: "MEDIUM",
  crypto: "HIGH",
};

/**
 * A small, explicit ticker list — never a guess from symbol formatting
 * alone — for situations whose primary asset carries no known
 * `PortfolioAssetType` (a broader-opportunity candidate the user has never
 * held or watchlisted with a typed holding). Kept intentionally short and
 * unambiguous; anything not on this list falls through to `null`
 * ("genuinely unknown") rather than a fabricated tier.
 */
const KNOWN_CRYPTO_SYMBOLS = new Set([
  "BTC",
  "ETH",
  "SOL",
  "XRP",
  "DOGE",
  "ADA",
  "AVAX",
  "LINK",
  "DOT",
  "MATIC",
  "LTC",
  "BCH",
  "UNI",
  "ATOM",
]);

/**
 * `null` means genuinely unknown — the caller (`classifier.ts`) must treat
 * that as `RiskAlignment: "UNKNOWN"`, never default it to `LOW`/`MEDIUM`.
 * `knownAssetType` (from an actual held/typed position) always takes
 * precedence over the symbol heuristic.
 */
export function assetRiskTierForSymbol(
  symbol: string,
  knownAssetType: PortfolioAssetType | null | undefined,
): AssetRiskTier | null {
  if (knownAssetType) return ASSET_TYPE_RISK_TIER[knownAssetType];
  if (KNOWN_CRYPTO_SYMBOLS.has(symbol.toUpperCase())) return "HIGH";
  return null;
}
