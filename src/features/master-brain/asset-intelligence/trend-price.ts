import { computeTrendStructure } from "@/features/master-brain/market-intelligence/trend-volatility";
import type { AssetChartPoint } from "@/lib/market-data";
import type {
  PriceStructure,
  RangeBehavior,
  StructuralEvent,
  SwingStructure,
  TrendDNA,
} from "@/features/master-brain/asset-intelligence/types";
import type { TrendAlignment } from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 5 §5.4/§5.5 — Trend DNA and structural price behavior.
 *
 * Trend DNA REUSEs Phase 4's `computeTrendStructure()` verbatim (ADAPT
 * classification for the module, REUSE_AS_IS for the function itself) —
 * the hierarchical short/medium/long-term trend math doesn't care whether
 * the closes belong to an index or a single asset. `persistenceTicks` is
 * the one addition, derived from the caller-supplied `previous` AssetState
 * slice, mirroring `market-intelligence/regime.ts`'s own persistence
 * pattern.
 *
 * Structural price behavior is genuinely new: real pivot-point swing
 * detection over already-fetched closes, never a fabricated exact support/
 * resistance level (§5.5's explicit requirement) — every reference price
 * used is a real observed close.
 */

// PROVISIONAL_CALIBRATION_DEFAULT
const SWING_PIVOT_WINDOW_DAYS = 5;
const STRUCTURAL_REFERENCE_WINDOW_DAYS = 20;
const BREAKOUT_CONFIRMATION_DAYS = 3;
const RANGE_COMPRESSION_RATIO = 0.7;
const RANGE_EXPANSION_RATIO = 1.4;

export function computeTrendDNA(
  closes: AssetChartPoint[],
  previousAlignment: TrendAlignment | null,
  previousPersistenceTicks: number,
): TrendDNA {
  const base = computeTrendStructure(closes);
  const persistenceTicks =
    previousAlignment === null
      ? 1
      : previousAlignment === base.alignment
        ? previousPersistenceTicks + 1
        : 1;
  return { ...base, persistenceTicks };
}

type Pivot = { index: number; price: number; kind: "HIGH" | "LOW" };

/** Real local-extremum pivot detection — a point is a swing high/low only when it's the max/min within a symmetric window of real neighboring closes, never an invented level. */
function findPivots(sorted: AssetChartPoint[], window: number): Pivot[] {
  const pivots: Pivot[] = [];
  for (let i = window; i < sorted.length - window; i += 1) {
    const slice = sorted.slice(i - window, i + window + 1);
    const price = sorted[i].price;
    if (price === Math.max(...slice.map((p) => p.price)))
      pivots.push({ index: i, price, kind: "HIGH" });
    else if (price === Math.min(...slice.map((p) => p.price)))
      pivots.push({ index: i, price, kind: "LOW" });
  }
  return pivots;
}

function resolveSwingStructure(pivots: Pivot[]): SwingStructure {
  const highs = pivots.filter((p) => p.kind === "HIGH").slice(-2);
  const lows = pivots.filter((p) => p.kind === "LOW").slice(-2);
  if (highs.length < 2 || lows.length < 2) return "INSUFFICIENT_DATA";
  const higherHighs = highs[1].price > highs[0].price;
  const higherLows = lows[1].price > lows[0].price;
  if (higherHighs && higherLows) return "HIGHER_HIGH_HIGHER_LOW";
  if (!higherHighs && !higherLows) return "LOWER_HIGH_LOWER_LOW";
  return "MIXED";
}

function resolveRangeBehavior(sorted: AssetChartPoint[], mediumTermFlat: boolean): RangeBehavior {
  if (sorted.length < STRUCTURAL_REFERENCE_WINDOW_DAYS * 2) return "INSUFFICIENT_DATA";
  const shortSlice = sorted.slice(-STRUCTURAL_REFERENCE_WINDOW_DAYS);
  const longSlice = sorted.slice(
    -STRUCTURAL_REFERENCE_WINDOW_DAYS * 2,
    -STRUCTURAL_REFERENCE_WINDOW_DAYS,
  );
  const shortRange =
    Math.max(...shortSlice.map((p) => p.price)) - Math.min(...shortSlice.map((p) => p.price));
  const longRange =
    Math.max(...longSlice.map((p) => p.price)) - Math.min(...longSlice.map((p) => p.price));
  if (!mediumTermFlat) return "TRENDING";
  if (longRange <= 0) return "RANGING";
  const ratio = shortRange / longRange;
  if (ratio <= RANGE_COMPRESSION_RATIO) return "COMPRESSING";
  if (ratio >= RANGE_EXPANSION_RATIO) return "EXPANDING";
  return "RANGING";
}

function resolveStructuralEvent(sorted: AssetChartPoint[]): {
  event: StructuralEvent;
  referencePrice: number | null;
} {
  if (sorted.length < STRUCTURAL_REFERENCE_WINDOW_DAYS + BREAKOUT_CONFIRMATION_DAYS + 1) {
    return { event: "NONE", referencePrice: null };
  }
  const latest = sorted[sorted.length - 1].price;
  const referenceWindow = sorted.slice(
    -(STRUCTURAL_REFERENCE_WINDOW_DAYS + BREAKOUT_CONFIRMATION_DAYS) - 1,
    -BREAKOUT_CONFIRMATION_DAYS - 1,
  );
  const referenceHigh = Math.max(...referenceWindow.map((p) => p.price));
  const referenceLow = Math.min(...referenceWindow.map((p) => p.price));
  const recentDays = sorted.slice(-BREAKOUT_CONFIRMATION_DAYS);

  if (latest > referenceHigh) {
    const daysAbove = recentDays.filter((p) => p.price > referenceHigh).length;
    return {
      event:
        daysAbove >= BREAKOUT_CONFIRMATION_DAYS - 1 ? "BREAKOUT_CONFIRMED" : "BREAKOUT_ATTEMPT",
      referencePrice: referenceHigh,
    };
  }
  if (latest < referenceLow) {
    return { event: "BREAKDOWN", referencePrice: referenceLow };
  }
  const wasBelowReferenceLow = recentDays.slice(0, -1).some((p) => p.price < referenceLow);
  if (wasBelowReferenceLow && latest >= referenceLow) {
    return { event: "RECOVERY", referencePrice: referenceLow };
  }
  return { event: "NONE", referencePrice: null };
}

export function computePriceStructure(
  closes: AssetChartPoint[],
  mediumTermFlat: boolean,
): PriceStructure {
  const sorted = [...closes].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const pivots = findPivots(sorted, SWING_PIVOT_WINDOW_DAYS);
  const swingStructure = resolveSwingStructure(pivots);
  const rangeBehavior = resolveRangeBehavior(sorted, mediumTermFlat);
  const { event: structuralEvent, referencePrice } = resolveStructuralEvent(sorted);

  const latest = sorted[sorted.length - 1]?.price ?? null;
  const extensionFromReferencePercent =
    latest !== null && referencePrice !== null && referencePrice > 0
      ? ((latest - referencePrice) / referencePrice) * 100
      : null;

  const reasons = [
    `swing:${swingStructure.toLowerCase()}`,
    `range:${rangeBehavior.toLowerCase()}`,
    `event:${structuralEvent.toLowerCase()}`,
  ];

  return { swingStructure, rangeBehavior, structuralEvent, extensionFromReferencePercent, reasons };
}
