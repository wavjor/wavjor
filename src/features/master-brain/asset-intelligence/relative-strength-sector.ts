import { computeBenchmarkRelativeReturn } from "@/features/market-intelligence/metrics";
import { SECTOR_ROTATION_WINDOW_TRADING_DAYS } from "@/features/master-brain/market-intelligence/sector-breadth";
import type { AssetChartPoint } from "@/lib/market-data";
import type {
  RelativeStrength,
  RelativeStrengthReading,
  RelativeStrengthState,
  SectorEnvironmentFit,
  SectorThemeAlignment,
} from "@/features/master-brain/asset-intelligence/types";
import type { SectorRotationLabel } from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 5 §5.9/§5.10 — Relative Strength and Sector/Theme
 * Alignment.
 *
 * Relative strength REUSEs Phase 4's `computeBenchmarkRelativeReturn()`
 * (`market-intelligence/metrics.ts`, the legacy provider-neutral math
 * module — REUSE_AS_IS) against exactly two real benchmarks: the broad
 * market index (always) and, only when the asset's sector is known and
 * covered by `SECTOR_BENCHMARK_CATALOG`, its own sector ETF (§5.9's "peers
 * where current infrastructure supports a defensible peer set" — no
 * invented peer basket, only the two real, already-proven benchmark
 * relationships this app has). Same rotation window
 * (`SECTOR_ROTATION_WINDOW_TRADING_DAYS`) and label thresholds as Phase 4's
 * sector rotation, for a consistent LEADING/IMPROVING/NEUTRAL/WEAKENING/
 * LAGGING vocabulary across both engines — the one asset-specific addition
 * is INSUFFICIENT_DATA when there isn't enough asset history, which Phase
 * 4's sector-level classifier doesn't need (sector ETF history is always
 * available) but per-symbol history sometimes isn't.
 *
 * Sector/theme alignment consumes the canonical `MarketState.sectorRotation`
 * entry for this asset's sector (never re-derives rotation itself) and
 * crosses it with the asset's own relative strength to distinguish "strong
 * asset in a strong sector" from "strong asset in a weak sector" (§5.10) —
 * deliberately not collapsed into a BUY/AVOID signal.
 */

// PROVISIONAL_CALIBRATION_DEFAULT — identical thresholds to Phase 4's sector
// rotation classifier (`sector-breadth.ts`), reused for vocabulary consistency.
const LEADING_THRESHOLD_PERCENT = 3;
const NEUTRAL_BAND_PERCENT = 0.5;

function labelFromRelativeReturn(relativeReturnPercent: number | null): RelativeStrengthState {
  if (relativeReturnPercent === null) return "INSUFFICIENT_DATA";
  if (relativeReturnPercent >= LEADING_THRESHOLD_PERCENT) return "LEADING";
  if (relativeReturnPercent >= NEUTRAL_BAND_PERCENT) return "IMPROVING";
  if (relativeReturnPercent > -NEUTRAL_BAND_PERCENT) return "NEUTRAL";
  if (relativeReturnPercent > -LEADING_THRESHOLD_PERCENT) return "WEAKENING";
  return "LAGGING";
}

export function computeRelativeStrengthReading(
  assetCloses: AssetChartPoint[],
  benchmarkCloses: AssetChartPoint[],
  previous: RelativeStrengthReading | null,
): RelativeStrengthReading {
  const result = computeBenchmarkRelativeReturn(
    assetCloses,
    benchmarkCloses,
    SECTOR_ROTATION_WINDOW_TRADING_DAYS,
  );
  const relativeReturnPercent = result?.relativeReturn ?? null;
  const state = labelFromRelativeReturn(relativeReturnPercent);
  const previousState = previous?.state ?? null;
  const persistenceTicks = previousState === state ? (previous?.persistenceTicks ?? 0) + 1 : 1;
  return { state, relativeReturnPercent, previousState, persistenceTicks };
}

export function computeRelativeStrength(
  assetCloses: AssetChartPoint[],
  marketBenchmarkCloses: AssetChartPoint[],
  sectorBenchmarkCloses: AssetChartPoint[] | null,
  previous: RelativeStrength | null,
): RelativeStrength {
  const vsMarket = computeRelativeStrengthReading(
    assetCloses,
    marketBenchmarkCloses,
    previous?.vsMarket ?? null,
  );
  const vsSector = sectorBenchmarkCloses
    ? computeRelativeStrengthReading(assetCloses, sectorBenchmarkCloses, previous?.vsSector ?? null)
    : null;

  const reasons = [`vs-market:${vsMarket.state.toLowerCase()}`];
  if (vsSector) reasons.push(`vs-sector:${vsSector.state.toLowerCase()}`);
  else reasons.push("vs-sector:unavailable");

  return { vsMarket, vsSector, reasons };
}

const STRONG_STATES: RelativeStrengthState[] = ["LEADING", "IMPROVING"];
const WEAK_STATES: RelativeStrengthState[] = ["WEAKENING", "LAGGING"];
const STRONG_SECTOR_LABELS: SectorRotationLabel[] = ["LEADING", "IMPROVING"];
const WEAK_SECTOR_LABELS: SectorRotationLabel[] = ["WEAKENING", "LAGGING"];

export function computeSectorThemeAlignment(
  sector: string | null,
  sectorRotationLabel: SectorRotationLabel | null,
  assetRelativeStrengthVsMarket: RelativeStrengthState,
): SectorThemeAlignment {
  const reasons: string[] = [];
  if (!sector || !sectorRotationLabel) {
    reasons.push("sector-context:unknown");
    return { sector, sectorRotationLabel: null, fit: "UNKNOWN", reasons };
  }

  const assetStrong = STRONG_STATES.includes(assetRelativeStrengthVsMarket);
  const assetWeak = WEAK_STATES.includes(assetRelativeStrengthVsMarket);
  const sectorStrong = STRONG_SECTOR_LABELS.includes(sectorRotationLabel);
  const sectorWeak = WEAK_SECTOR_LABELS.includes(sectorRotationLabel);

  let fit: SectorEnvironmentFit = "NEUTRAL";
  if (assetStrong && sectorStrong) fit = "STRONG_ASSET_STRONG_SECTOR";
  else if (assetStrong && sectorWeak) fit = "STRONG_ASSET_WEAK_SECTOR";
  else if (assetWeak && sectorStrong) fit = "WEAK_ASSET_STRONG_SECTOR";
  else if (assetWeak && sectorWeak) fit = "WEAK_ASSET_WEAK_SECTOR";

  reasons.push(
    `sector:${sector.toLowerCase()}`,
    `sector-rotation:${sectorRotationLabel.toLowerCase()}`,
    `fit:${fit.toLowerCase()}`,
  );
  return { sector, sectorRotationLabel, fit, reasons };
}
