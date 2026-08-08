import type { SectorMoveClassification } from "@/features/sector-intelligence/types";

/**
 * Phase 5F — pure, deterministic move-classification math. No I/O, no AI.
 * Never infers causality or WHY a move happened — only WHETHER the asset's
 * move tracked its sector, tracked the broader market, was isolated to the
 * asset itself, or was ambiguous. That distinction (level vs relative vs
 * classification) mirrors this app's existing "distinguish level/change/
 * trend/regime, never collapse into one signal" discipline (5E).
 */

/** An asset's own raw return over the window must reach at least this magnitude (percentage points, inclusive) before its move is even considered worth attributing — a sub-noise move classified as "company-specific" would overclaim. */
export const MATERIAL_MOVE_THRESHOLD_PERCENT = 3;

/** A relative-return magnitude at or below this band (percentage points) counts as "moved together"; above it counts as "diverged". Same conservative-band spirit as `macro-intelligence/metrics.ts`'s trend bands. */
export const ALIGNED_BAND_PERCENT = 1.5;

export type SectorMoveClassificationInput = {
  /** The asset's own raw return over the window — `null` when unavailable degrades the whole classification to `UNKNOWN`, never a partial guess. */
  assetReturn: number | null;
  /** `assetReturn - sectorBenchmarkReturn`, date-aligned (see `computeBenchmarkRelativeReturn`). */
  assetVsSectorRelative: number | null;
  /** `sectorBenchmarkReturn - marketBenchmarkReturn`, date-aligned. */
  sectorVsMarketRelative: number | null;
};

export type SectorMoveClassificationResult = {
  classification: SectorMoveClassification;
  /** Every rule that decided this outcome, in order — the full audit trail, never an opaque label. */
  reasons: string[];
};

/**
 * The full decision table (2x2 on "did the asset diverge from its sector"
 * × "did the sector diverge from the market"), gated by a materiality check
 * on the asset's own move and null-safety on every input:
 *
 * | asset÷sector | sector÷market | classification    |
 * |--------------|---------------|--------------------|
 * | diverged     | tracked       | COMPANY_SPECIFIC   |
 * | tracked      | diverged      | SECTOR_ALIGNED     |
 * | tracked      | tracked       | MARKET_ALIGNED     |
 * | diverged     | diverged      | MIXED              |
 *
 * This table alone is sufficient (no separate asset-vs-market check needed):
 * asset-vs-market relative return is algebraically
 * `assetVsSectorRelative + sectorVsMarketRelative`, so the two inputs here
 * already fully determine it.
 */
export function classifySectorMove(
  input: SectorMoveClassificationInput,
): SectorMoveClassificationResult {
  if (
    input.assetReturn === null ||
    input.assetVsSectorRelative === null ||
    input.sectorVsMarketRelative === null
  ) {
    return { classification: "UNKNOWN", reasons: ["insufficient-data"] };
  }

  if (Math.abs(input.assetReturn) < MATERIAL_MOVE_THRESHOLD_PERCENT) {
    return { classification: "UNKNOWN", reasons: ["asset-move-not-material"] };
  }

  const assetDivergedFromSector = Math.abs(input.assetVsSectorRelative) > ALIGNED_BAND_PERCENT;
  const sectorDivergedFromMarket = Math.abs(input.sectorVsMarketRelative) > ALIGNED_BAND_PERCENT;

  if (assetDivergedFromSector && !sectorDivergedFromMarket) {
    return {
      classification: "COMPANY_SPECIFIC",
      reasons: ["asset-diverged-from-sector", "sector-tracked-market"],
    };
  }
  if (!assetDivergedFromSector && sectorDivergedFromMarket) {
    return {
      classification: "SECTOR_ALIGNED",
      reasons: ["asset-tracked-sector", "sector-diverged-from-market"],
    };
  }
  if (!assetDivergedFromSector && !sectorDivergedFromMarket) {
    return {
      classification: "MARKET_ALIGNED",
      reasons: ["asset-tracked-sector", "sector-tracked-market"],
    };
  }
  return {
    classification: "MIXED",
    reasons: ["asset-diverged-from-sector", "sector-diverged-from-market"],
  };
}
