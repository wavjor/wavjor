import type {
  RadarEvidenceQuality,
  RadarEvidenceRef,
  RadarFreshnessState,
  RadarMagnitude,
  RadarRelevance,
  RadarSeverity,
  RadarSeverityBand,
  RadarSituationType,
  RadarTimeSensitivity,
} from "@/features/radar-engine/types";

/**
 * Importance/severity — bounded, deterministic, reason-coded. The internal
 * 0-100 score exists for material-change detection and audit; user-facing
 * contracts route on the band (no fake precision).
 *
 * Exact calculation (every term emitted as `component:<name>=<value>`):
 *   magnitude   = HIGH 30 / MEDIUM 18 / LOW 8 / NONE 0
 *   quality     = min(20, familyCount × 4 + (maxConfidence ≥ 60 ? 8 :
 *                 maxConfidence > 0 ? 4 : 0))
 *   userImpact  = round(personalImpact × 0.3)  ≤ 30   (personalization
 *                 raises PRIORITY here — never the magnitude/truth terms)
 *   urgency     = IMMEDIATE 15 / ELEVATED 8 / ROUTINE 0
 * clamped to [0, 100], then FAIL-CLOSED: with zero live supporting
 * evidence the score is capped at `NO_LIVE_EVIDENCE_SCORE_CAP` so a
 * mock/stale-only situation can never band above NORMAL.
 * Bands: ≥70 CRITICAL, ≥45 IMPORTANT, else NORMAL.
 */

export const SEVERITY_CRITICAL_MIN_SCORE = 70;
export const SEVERITY_IMPORTANT_MIN_SCORE = 45;
/** A situation with no live supporting evidence can never band above NORMAL. */
export const NO_LIVE_EVIDENCE_SCORE_CAP = 30;

/** Objective situation size — the max supporting Fusion importance band. Personalization never touches this. */
export function computeRadarMagnitude(refs: RadarEvidenceRef[]): RadarMagnitude {
  const supporting = refs.filter((ref) => ref.supportStatus === "SUPPORTING");
  if (supporting.length === 0) {
    return { band: "NONE", reasons: ["magnitude:no-live-supporting-evidence"] };
  }
  const order = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const;
  const best = supporting.reduce((max, ref) =>
    order[ref.importanceBand] > order[max.importanceBand] ? ref : max,
  );
  return {
    band: best.importanceBand,
    reasons: [`magnitude:max-fusion-importance=${best.importanceBand}`],
  };
}

/**
 * Genuine time sensitivity — a deterministic map from what the evidence IS,
 * gated on freshness (nothing stale/unknown can be time-sensitive):
 * - a FRESH company event → IMMEDIATE (news-driven, minutes-to-days).
 * - a FRESH short-window (5D) move, or a FRESH macro shift → ELEVATED.
 * - everything else → ROUTINE.
 */
export function computeTimeSensitivity(
  situationType: RadarSituationType,
  refs: RadarEvidenceRef[],
  freshness: RadarFreshnessState,
): { timeSensitivity: RadarTimeSensitivity; reasons: string[] } {
  if (freshness !== "FRESH") {
    return { timeSensitivity: "ROUTINE", reasons: ["urgency:not-fresh"] };
  }
  if (situationType === "COMPANY_EVENT") {
    return { timeSensitivity: "IMMEDIATE", reasons: ["urgency:fresh-company-event"] };
  }
  const hasShortWindow = refs.some(
    (ref) => ref.supportStatus === "SUPPORTING" && ref.window === "5D",
  );
  if (hasShortWindow) {
    return { timeSensitivity: "ELEVATED", reasons: ["urgency:fresh-short-window-move"] };
  }
  if (situationType === "MACRO_SHIFT") {
    return { timeSensitivity: "ELEVATED", reasons: ["urgency:fresh-macro-shift"] };
  }
  return { timeSensitivity: "ROUTINE", reasons: ["urgency:no-time-critical-basis"] };
}

const MAGNITUDE_POINTS: Record<RadarMagnitude["band"], number> = {
  HIGH: 30,
  MEDIUM: 18,
  LOW: 8,
  NONE: 0,
};

const URGENCY_POINTS: Record<RadarTimeSensitivity, number> = {
  IMMEDIATE: 15,
  ELEVATED: 8,
  ROUTINE: 0,
};

function bandForScore(score: number): RadarSeverityBand {
  if (score >= SEVERITY_CRITICAL_MIN_SCORE) return "CRITICAL";
  if (score >= SEVERITY_IMPORTANT_MIN_SCORE) return "IMPORTANT";
  return "NORMAL";
}

export function computeRadarSeverity(params: {
  magnitude: RadarMagnitude;
  quality: RadarEvidenceQuality;
  relevance: RadarRelevance;
  timeSensitivity: RadarTimeSensitivity;
}): RadarSeverity {
  const { magnitude, quality, relevance, timeSensitivity } = params;

  const magnitudePoints = MAGNITUDE_POINTS[magnitude.band];
  const confidenceBonus =
    quality.maxConfidenceScore >= 60 ? 8 : quality.maxConfidenceScore > 0 ? 4 : 0;
  const qualityPoints = Math.min(20, quality.familyCount * 4 + confidenceBonus);
  const userImpactPoints = Math.round(relevance.personalImpact * 0.3);
  const urgencyPoints = URGENCY_POINTS[timeSensitivity];

  const components = [
    `component:magnitude=${magnitudePoints}`,
    `component:evidence-quality=${qualityPoints}`,
    `component:user-impact=${userImpactPoints}`,
    `component:urgency=${urgencyPoints}`,
  ];

  let score = Math.max(
    0,
    Math.min(100, magnitudePoints + qualityPoints + userImpactPoints + urgencyPoints),
  );

  // Fail closed: no live support → severity cannot leave NORMAL.
  if (quality.liveSupportingCount === 0 && score > NO_LIVE_EVIDENCE_SCORE_CAP) {
    score = NO_LIVE_EVIDENCE_SCORE_CAP;
    components.push(`component:no-live-evidence-cap=${NO_LIVE_EVIDENCE_SCORE_CAP}`);
  }

  return { score, band: bandForScore(score), components };
}
