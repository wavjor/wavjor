import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { SignalRecord } from "@/features/signal-engine/types";
import type { ActiveStateSummary, ChangeClass } from "@/features/background-orchestration/types";

/**
 * Priority — deterministic scheduling weight. Higher priority means
 * EARLIER/first-in-line evaluation; it never changes what any engine
 * concludes (the boost inputs are read-only summaries of already-persisted
 * Signal/Radar state).
 */

export const BASE_PRIORITY: Record<ChangeClass, number> = {
  URGENT_CHANGE: 90,
  MEANINGFUL_CHANGE: 60,
  DATA_UNAVAILABLE: 40,
  BASELINE: 30,
  MINOR_CHANGE: 20,
  NO_CHANGE: 10,
};

export const CRITICAL_RADAR_BOOST = 20;
export const CHANGING_RADAR_BOOST = 10;
export const SIGNAL_REVIEW_DUE_BOOST = 15;
export const SIGNAL_NEARING_STALE_BOOST = 10;

/** Mirrors the engines' own 72h staleness rule (deliberately duplicated, not imported — orchestration tuning must never silently retune a frozen engine). */
export const EVIDENCE_STALE_AT_HOURS = 72;
export const NEARING_STALE_WINDOW_HOURS = 12;

const RADAR_ACTIVE_FAMILY = new Set(["NEW", "ACTIVE", "STRENGTHENING", "WEAKENING"]);
const SIGNAL_ACTIVE_FAMILY = new Set(["NEW", "ACTIVE", "STRENGTHENING", "WEAKENING"]);

function newestEvidenceAgeHours(
  evidence: { observedAt: string; isSimulated: boolean }[],
  evaluatedAt: string,
): number | null {
  const evaluatedMs = Date.parse(evaluatedAt);
  if (Number.isNaN(evaluatedMs)) return null;
  let newest: number | null = null;
  for (const ref of evidence) {
    if (ref.isSimulated) continue;
    const observedMs = Date.parse(ref.observedAt);
    if (Number.isNaN(observedMs)) continue;
    const age = (evaluatedMs - observedMs) / (1000 * 60 * 60);
    if (newest === null || age < newest) newest = age;
  }
  return newest;
}

/** Compact read-only summary of persisted Signal/Radar state — the ONLY personal-state input the scheduler ever sees. */
export function summarizeActiveState(
  radarSituations: RadarSituationRecord[],
  signals: SignalRecord[],
  evaluatedAt: string,
): ActiveStateSummary {
  const activeRadar = radarSituations.filter((record) => RADAR_ACTIVE_FAMILY.has(record.lifecycle));
  const activeSignals = signals.filter((record) => SIGNAL_ACTIVE_FAMILY.has(record.lifecycle));
  const evaluatedMs = Date.parse(evaluatedAt);

  let signalsDueForReview = 0;
  let signalsNearingStale = 0;
  for (const signal of activeSignals) {
    if (
      signal.review.reviewAt !== null &&
      !Number.isNaN(evaluatedMs) &&
      !Number.isNaN(Date.parse(signal.review.reviewAt)) &&
      Date.parse(signal.review.reviewAt) <= evaluatedMs
    ) {
      signalsDueForReview += 1;
    }
    const age = newestEvidenceAgeHours(signal.evidence, evaluatedAt);
    if (
      age !== null &&
      age >= EVIDENCE_STALE_AT_HOURS - NEARING_STALE_WINDOW_HOURS &&
      age < EVIDENCE_STALE_AT_HOURS
    ) {
      signalsNearingStale += 1;
    }
  }

  return {
    criticalRadarCount: activeRadar.filter((record) => record.severity.band === "CRITICAL").length,
    changingRadarCount: activeRadar.filter(
      (record) => record.lifecycle === "STRENGTHENING" || record.lifecycle === "WEAKENING",
    ).length,
    signalsDueForReview,
    signalsNearingStale,
  };
}

export function computePriority(
  changeClass: ChangeClass,
  summary: ActiveStateSummary | null,
): { priority: number; reasons: string[] } {
  let priority = BASE_PRIORITY[changeClass];
  const reasons = [`priority:base-change-class=${changeClass}`];
  if (summary) {
    if (summary.criticalRadarCount > 0) {
      priority += CRITICAL_RADAR_BOOST;
      reasons.push("priority:critical-radar-active");
    }
    if (summary.changingRadarCount > 0) {
      priority += CHANGING_RADAR_BOOST;
      reasons.push("priority:radar-strengthening-or-weakening");
    }
    if (summary.signalsDueForReview > 0) {
      priority += SIGNAL_REVIEW_DUE_BOOST;
      reasons.push("priority:signal-review-due");
    }
    if (summary.signalsNearingStale > 0) {
      priority += SIGNAL_NEARING_STALE_BOOST;
      reasons.push("priority:signal-evidence-nearing-stale");
    }
  }
  return { priority: Math.max(0, Math.min(100, priority)), reasons };
}
