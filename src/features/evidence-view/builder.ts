import type { CauseDriver } from "@/features/cause-attribution/types";
import { CONFIRMATION_THRESHOLD_SCORE } from "@/features/thesis-lifecycle/confirmation-gate";
import type {
  EvidenceView,
  EvidenceViewDriver,
  EvidenceViewMetric,
} from "@/features/evidence-view/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Market Intelligence V2 Phase 9 — builds the "Why Wavjor thinks this"
 * view from an already-persisted `RadarSituationRecord`. Pure, zero I/O.
 */

function toViewDriver(driver: CauseDriver): EvidenceViewDriver {
  return {
    driverType: driver.driverType,
    isCatalystLike: driver.isCatalystLike,
    direction: driver.direction,
    headline: driver.headline,
    sourceName: driver.sourceName,
    sourceUrl: driver.sourceUrl,
    effectiveAt: driver.effectiveAt,
    observedAt: driver.observedAt,
    supportScore: driver.supportScore,
    isSimulated: driver.isSimulated,
    provenance: driver.provenance,
  };
}

/** Real metric only when a driver of `driverType` exists AND carries a `rawMetricValue` — never fabricated when the type merely matched. */
function findMetric(
  drivers: CauseDriver[],
  driverType: CauseDriver["driverType"],
): EvidenceViewMetric | null {
  const driver = drivers.find(
    (item) => item.driverType === driverType && item.rawMetricValue !== null,
  );
  if (!driver || driver.rawMetricValue === null) return null;
  return {
    value: driver.rawMetricValue,
    benchmarkSymbol: driver.benchmarkSymbol,
    observedAt: driver.observedAt,
    isSimulated: driver.isSimulated,
  };
}

function buildConfirmationConditions(situation: RadarSituationRecord): string[] {
  const thesis = situation.thesis;
  if (!thesis) return ["confirmation:no-thesis-established"];
  if (thesis.state === "CONFIRMED") return ["confirmation:already-confirmed"];
  if (thesis.state === "INVALIDATED" || thesis.state === "RESOLVED") {
    return ["confirmation:not-applicable-terminal-state"];
  }
  const gap = CONFIRMATION_THRESHOLD_SCORE - thesis.confirmationScore;
  return gap > 0
    ? [`confirmation:needs-additional-evidence:${gap}-points-to-threshold`]
    : ["confirmation:threshold-met-awaiting-next-evaluation"];
}

function buildInvalidationConditions(situation: RadarSituationRecord): string[] {
  const conditions: string[] = [];
  if (situation.cause?.directionFit === "CONTRADICTORY") {
    conditions.push("invalidation:contradicting-cause-evidence-present");
  }
  if (situation.thesis?.state === "WEAKENING") {
    conditions.push("invalidation:continued-weakening-would-invalidate");
  }
  if (situation.cause && situation.cause.contradictingEvidence.length > 0) {
    conditions.push(
      `invalidation:${situation.cause.contradictingEvidence.length}-contradicting-evidence-items`,
    );
  }
  return conditions.length > 0 ? conditions : ["invalidation:no-active-invalidation-signal"];
}

function buildWatchNext(situation: RadarSituationRecord): string[] {
  const action = situation.decisionGuidance?.action;
  if (!action) return ["watch-next:decision-guidance-unavailable"];
  return [`watch-next:${action.toLowerCase().replace(/_/g, "-")}`];
}

export function buildEvidenceView(situation: RadarSituationRecord): EvidenceView {
  const cause = situation.cause;
  const allDrivers = cause
    ? [...(cause.primaryDriver ? [cause.primaryDriver] : []), ...cause.supportingDrivers]
    : [];

  return {
    radarSituationId: situation.radarSituationId,
    symbol: situation.primarySymbol,
    causeClassification: cause?.classification ?? "CAUSE_UNKNOWN",
    primaryDriver: cause?.primaryDriver ? toViewDriver(cause.primaryDriver) : null,
    supportingFactors: (cause?.supportingDrivers ?? []).map(toViewDriver),
    contradictions: cause?.contradictingEvidence ?? [],
    momentum: findMetric(allDrivers, "MOMENTUM"),
    relativeStrength: findMetric(allDrivers, "RELATIVE_STRENGTH"),
    volume: findMetric(allDrivers, "VOLUME"),
    sectorProxy: findMetric(allDrivers, "SECTOR_MOVE"),
    thesisState: situation.thesis?.state ?? null,
    thesisSinceAt: situation.thesis?.sinceAt ?? null,
    thesisHorizon: situation.thesis?.horizon ?? null,
    confirmationScore: situation.thesis?.confirmationScore ?? null,
    setupQualityBand: situation.decisionGuidance?.setupQuality.band ?? null,
    actionConfidenceBand: situation.decisionGuidance?.actionConfidence.band ?? null,
    action: situation.decisionGuidance?.action ?? null,
    confirmationConditions: buildConfirmationConditions(situation),
    invalidationConditions: buildInvalidationConditions(situation),
    watchNext: buildWatchNext(situation),
    provenance: situation.provenance,
    isSimulated: situation.isSimulated,
    observedAt: situation.lastObservedAt,
  };
}
