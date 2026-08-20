import { computeBenchmarkRelativeReturn } from "@/features/market-intelligence/metrics";
import { SECTOR_BENCHMARK_CATALOG } from "@/features/sector-intelligence/catalog";
import type { AssetChartPoint } from "@/lib/market-data";
import type {
  BreadthState,
  LeadershipConcentration,
  MarketBreadth,
  SectorRotation,
  SectorRotationEntry,
  SectorRotationLabel,
  TrendDirection,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 §4.4/§4.8 — global sector rotation and, derived from
 * it, market breadth.
 *
 * ADAPTs `sector-intelligence/catalog.ts`'s real, portfolio-independent
 * `SECTOR_BENCHMARK_CATALOG` (11 real SPDR sector ETFs) — REUSE_AS_IS for
 * the catalog itself, and reuses `market-intelligence/metrics.ts`'s pure
 * `computeBenchmarkRelativeReturn()` unmodified. `sector-intelligence/
 * builder.ts` itself is NOT reused here: that module is deliberately
 * scoped to a portfolio's own holdings' sectors (`fact-builder.ts` selects
 * which sectors to fetch FROM a user's holdings), which is exactly the
 * per-user coupling §4.2's global-only contract forbids. This module
 * computes rotation across ALL 11 catalog sectors unconditionally — a
 * genuinely global, portfolio-independent read of the same real ETFs.
 *
 * Breadth (§4.4) is an honest, PARTIAL proxy: how many of the 11 sector
 * benchmarks are outperforming the broad market benchmark, never a
 * fabricated full-market advance/decline count (this app has no per-stock
 * daily universe to compute one). Reliability degradation for that
 * partial-coverage fact is applied by `engine.ts`, not here.
 */

// PROVISIONAL_CALIBRATION_DEFAULT
export const SECTOR_ROTATION_WINDOW_TRADING_DAYS = 20;
const LEADING_THRESHOLD_PERCENT = 3;
const NEUTRAL_BAND_PERCENT = 0.5;
const BROAD_LEADERSHIP_SHARE = 0.5; // fraction of covered sectors LEADING/IMPROVING to call concentration BROAD

/** Deduplicated by benchmark symbol (`Financials`/`Financial Services` share `XLF`) — never double-counts the same real ETF as two sectors. */
function uniqueCatalogEntries() {
  const seen = new Set<string>();
  return SECTOR_BENCHMARK_CATALOG.filter((entry) => {
    if (seen.has(entry.benchmarkSymbol)) return false;
    seen.add(entry.benchmarkSymbol);
    return true;
  }).sort((a, b) => a.sector.localeCompare(b.sector));
}

function labelFromRelativeReturn(relativeReturnPercent: number | null): SectorRotationLabel {
  if (relativeReturnPercent === null) return "NEUTRAL";
  if (relativeReturnPercent >= LEADING_THRESHOLD_PERCENT) return "LEADING";
  if (relativeReturnPercent >= NEUTRAL_BAND_PERCENT) return "IMPROVING";
  if (relativeReturnPercent > -NEUTRAL_BAND_PERCENT) return "NEUTRAL";
  if (relativeReturnPercent > -LEADING_THRESHOLD_PERCENT) return "WEAKENING";
  return "LAGGING";
}

export type SectorHistoryInput = {
  sector: string;
  benchmarkSymbol: string;
  /** `[]` when this run's history for this sector's ETF was unavailable — that sector simply produces no rank/label-with-data (missing stays missing), never a fabricated return. */
  closes: AssetChartPoint[];
};

export function computeSectorRotation(
  sectorHistories: SectorHistoryInput[],
  marketBenchmarkCloses: AssetChartPoint[],
  previous: SectorRotation | null,
): SectorRotation {
  const bySymbol = new Map(sectorHistories.map((entry) => [entry.benchmarkSymbol, entry]));
  const previousBySector = new Map(
    (previous?.sectors ?? []).map((entry) => [entry.sector, entry.label]),
  );

  const withReturns = uniqueCatalogEntries().map((catalogEntry) => {
    const history = bySymbol.get(catalogEntry.benchmarkSymbol);
    const relative = history
      ? computeBenchmarkRelativeReturn(
          history.closes,
          marketBenchmarkCloses,
          SECTOR_ROTATION_WINDOW_TRADING_DAYS,
        )
      : null;
    return {
      sector: catalogEntry.sector,
      benchmarkSymbol: catalogEntry.benchmarkSymbol,
      relativeReturnPercent: relative?.relativeReturn ?? null,
    };
  });

  // Rank among sectors that actually have a real relative return this run
  // — sorted by relative return descending, ties broken by sector name for
  // full determinism regardless of input ordering.
  const ranked = [...withReturns]
    .filter((entry) => entry.relativeReturnPercent !== null)
    .sort(
      (a, b) =>
        (b.relativeReturnPercent as number) - (a.relativeReturnPercent as number) ||
        a.sector.localeCompare(b.sector),
    );
  const rankBySector = new Map(ranked.map((entry, index) => [entry.sector, index + 1]));

  const sectors: SectorRotationEntry[] = withReturns
    .map((entry) => {
      const label = labelFromRelativeReturn(entry.relativeReturnPercent);
      const previousLabel = previousBySector.get(entry.sector) ?? null;
      return {
        sector: entry.sector,
        benchmarkSymbol: entry.benchmarkSymbol,
        label,
        relativeReturnPercent: entry.relativeReturnPercent,
        rank: rankBySector.get(entry.sector) ?? null,
        previousLabel,
        rotated: previousLabel !== null && previousLabel !== label,
      };
    })
    .sort((a, b) => a.sector.localeCompare(b.sector));

  const coveredCount = sectors.filter((s) => s.relativeReturnPercent !== null).length;
  const advancingCount = sectors.filter(
    (s) => s.label === "LEADING" || s.label === "IMPROVING",
  ).length;
  const leadershipConcentration: LeadershipConcentration =
    coveredCount === 0
      ? "UNKNOWN"
      : advancingCount >= Math.ceil(coveredCount * BROAD_LEADERSHIP_SHARE)
        ? "BROAD"
        : "NARROW";

  const rotatedSectors = sectors.filter((s) => s.rotated).map((s) => s.sector);
  const reasons = [
    `covered:${coveredCount}/${sectors.length}`,
    `leadership:${leadershipConcentration.toLowerCase()}`,
    ...(rotatedSectors.length > 0 ? [`rotated:${rotatedSectors.join(",")}`] : []),
  ];

  return { sectors, leadershipConcentration, reasons };
}

// PROVISIONAL_CALIBRATION_DEFAULT
const BROAD_PARTICIPATION_RATIO = 0.6;
const BREADTH_TREND_DELTA_RATIO = 0.15;

export function computeBreadth(
  rotation: SectorRotation,
  indexTrendDirection: TrendDirection,
  previous: MarketBreadth | null,
): MarketBreadth {
  const totalSectorsCovered = rotation.sectors.filter(
    (s) => s.relativeReturnPercent !== null,
  ).length;
  const participatingSectors = rotation.sectors.filter(
    (s) => s.relativeReturnPercent !== null && (s.relativeReturnPercent as number) > 0,
  ).length;

  if (totalSectorsCovered === 0) {
    return {
      state: "INSUFFICIENT_DATA",
      participatingSectors: 0,
      totalSectorsCovered: 0,
      divergesFromIndex: false,
      reasons: ["no-sector-history-available"],
    };
  }

  const ratio = participatingSectors / totalSectorsCovered;
  const currentLevel: BreadthState =
    ratio >= BROAD_PARTICIPATION_RATIO ? "BROAD_PARTICIPATION" : "NARROW_LEADERSHIP";

  let state: BreadthState = currentLevel;
  if (previous && previous.totalSectorsCovered > 0) {
    const previousRatio = previous.participatingSectors / previous.totalSectorsCovered;
    const delta = ratio - previousRatio;
    if (delta >= BREADTH_TREND_DELTA_RATIO) state = "IMPROVING";
    else if (delta <= -BREADTH_TREND_DELTA_RATIO) state = "DETERIORATING";
  }

  const breadthLeaning: TrendDirection = ratio >= 0.5 ? "UP" : "DOWN";
  const divergesFromIndex =
    (indexTrendDirection === "UP" && breadthLeaning === "DOWN") ||
    (indexTrendDirection === "DOWN" && breadthLeaning === "UP");

  const reasons = [`ratio:${(ratio * 100).toFixed(0)}%`, `level:${currentLevel.toLowerCase()}`];
  if (divergesFromIndex) reasons.push("diverges-from-index-trend");

  return { state, participatingSectors, totalSectorsCovered, divergesFromIndex, reasons };
}
