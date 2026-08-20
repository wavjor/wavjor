import type { ReliabilityBand } from "@/features/master-brain/reliability/types";
import type {
  MarketAnomaly,
  MarketAnomalySeverity,
  MarketAnomalyType,
  MarketBreadth,
  MarketRegimeLabel,
  SectorRotation,
  TrendStructure,
  VolatilityRegimeState,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 §4.11 — the anomaly engine. Detects UNUSUAL
 * conditions (structural disagreement between dimensions), never simply
 * "bad markets" (a plain `RISK_OFF_DETERIORATION` regime is not itself an
 * anomaly — every rule below fires on a specific cross-dimensional
 * inconsistency, not on a dimension being negative).
 *
 * Persistence (`firstSeenAt`/`latestSeenAt`/`persistenceTicks`) is tracked
 * by matching `id` (== `type`, since this state is a global singleton)
 * against the caller-supplied `previous` anomaly list — an anomaly type
 * absent from this run's output is implicitly resolved (§4.15's "major
 * anomaly emerges/resolves" is decided by diffing the two id sets, done in
 * `market-state-material-change.ts`, not by a flag on this type itself).
 */

// PROVISIONAL_CALIBRATION_DEFAULT
const PERSISTENT_ANOMALY_TICKS_FOR_HIGH_SEVERITY = 3;
/** Sector relative-return dispersion (percentage points, population stddev) below this counts as "moving together" — a real, computable, honestly-labeled PROXY for a correlation spike, never a true pairwise correlation matrix (this app has no per-pair correlation computation at the sector level). */
const LOW_DISPERSION_THRESHOLD_PERCENT = 1.0;

function baseSeverityFor(type: MarketAnomalyType): MarketAnomalySeverity {
  switch (type) {
    case "REGIME_INCONSISTENT_WITH_STRUCTURE":
      return "HIGH";
    case "PRICE_UP_BREADTH_DOWN":
    case "VOLATILITY_UP_INDEX_FLAT":
      return "MODERATE";
    default:
      return "LOW";
  }
}

function sectorReturnDispersion(rotation: SectorRotation): number | null {
  const values = rotation.sectors
    .map((s) => s.relativeReturnPercent)
    .filter((v): v is number => v !== null);
  if (values.length < 3) return null;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

type DetectedAnomaly = { type: MarketAnomalyType; evidence: string[] };

function detect(
  trendStructure: TrendStructure,
  breadth: MarketBreadth,
  volatilityRegime: VolatilityRegimeState,
  sectorRotation: SectorRotation,
  regimeLabel: MarketRegimeLabel,
): DetectedAnomaly[] {
  const detected: DetectedAnomaly[] = [];

  if (
    trendStructure.mediumTerm.direction === "UP" &&
    (breadth.state === "NARROW_LEADERSHIP" || breadth.state === "DETERIORATING")
  ) {
    detected.push({
      type: "PRICE_UP_BREADTH_DOWN",
      evidence: [
        `mediumTerm:up(${trendStructure.mediumTerm.returnPercent?.toFixed(2)}%)`,
        `breadth:${breadth.state.toLowerCase()}`,
      ],
    });
  }

  if (
    volatilityRegime.direction === "EXPANDING" &&
    trendStructure.mediumTerm.direction === "FLAT"
  ) {
    detected.push({
      type: "VOLATILITY_UP_INDEX_FLAT",
      evidence: [
        `volatility:expanding`,
        `mediumTerm:flat(${trendStructure.mediumTerm.returnPercent?.toFixed(2)}%)`,
      ],
    });
  }

  const leadingSectors = sectorRotation.sectors.filter((s) => s.label === "LEADING");
  if (
    sectorRotation.leadershipConcentration === "NARROW" &&
    leadingSectors.length >= 1 &&
    leadingSectors.length <= 2
  ) {
    detected.push({
      type: "NARROW_LEADERSHIP_CONCENTRATION",
      evidence: leadingSectors.map(
        (s) => `${s.sector}:leading(${s.relativeReturnPercent?.toFixed(2)}%)`,
      ),
    });
  }

  const dispersion = sectorReturnDispersion(sectorRotation);
  if (dispersion !== null && dispersion < LOW_DISPERSION_THRESHOLD_PERCENT) {
    detected.push({
      type: "CROSS_SECTOR_DISPERSION_COLLAPSE",
      evidence: [
        `dispersion:${dispersion.toFixed(2)}pp (below ${LOW_DISPERSION_THRESHOLD_PERCENT}pp)`,
      ],
    });
  }

  const REGIME_LOOKS_HEALTHY: ReadonlySet<MarketRegimeLabel> = new Set([
    "RISK_ON_BROAD_UPTREND",
    "RISK_ON_NARROW_UPTREND",
    "NEUTRAL_CONSOLIDATION",
  ]);
  if (breadth.divergesFromIndex && REGIME_LOOKS_HEALTHY.has(regimeLabel)) {
    detected.push({
      type: "REGIME_INCONSISTENT_WITH_STRUCTURE",
      evidence: [`regime:${regimeLabel.toLowerCase()}`, "breadth:diverges-from-index-trend"],
    });
  }

  return detected;
}

export function detectAnomalies(
  trendStructure: TrendStructure,
  breadth: MarketBreadth,
  volatilityRegime: VolatilityRegimeState,
  sectorRotation: SectorRotation,
  regimeLabel: MarketRegimeLabel,
  reliability: ReliabilityBand,
  previous: MarketAnomaly[],
  evaluatedAt: string,
): MarketAnomaly[] {
  const previousById = new Map(previous.map((a) => [a.id, a]));
  const detected = detect(trendStructure, breadth, volatilityRegime, sectorRotation, regimeLabel);

  return detected
    .map(({ type, evidence }) => {
      const priorEntry = previousById.get(type);
      const persistenceTicks = priorEntry ? priorEntry.persistenceTicks + 1 : 1;
      const severity =
        persistenceTicks >= PERSISTENT_ANOMALY_TICKS_FOR_HIGH_SEVERITY
          ? "HIGH"
          : baseSeverityFor(type);
      const anomaly: MarketAnomaly = {
        id: type,
        type,
        severity,
        evidence,
        reliability,
        firstSeenAt: priorEntry?.firstSeenAt ?? evaluatedAt,
        latestSeenAt: evaluatedAt,
        persistenceTicks,
      };
      return anomaly;
    })
    .sort((a, b) => a.type.localeCompare(b.type));
}
