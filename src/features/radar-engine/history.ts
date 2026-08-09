import type {
  RadarAssessment,
  RadarHistoryEvent,
  RadarLifecycleState,
  RadarSituationRecord,
} from "@/features/radar-engine/types";

/**
 * Radar history — immutable and auditable. This module only ever BUILDS
 * new event values; nothing in the engine mutates or rewrites a previously
 * written event, and the repositories enforce append-only at their own
 * boundary. Event ids are deterministic (`<radarSituationId>:h:<seq>` from
 * the previous record's `historyEventCount`) — no random ids, no wall-clock
 * reads — so identical inputs + identical previous state produce
 * byte-identical history.
 *
 * "Why did Wavjor start/stop watching this? Why did it become more
 * important?" is answered by replaying these before/after snapshots,
 * reason codes, and evidence deltas — never by an LLM.
 */

export function nextRadarEventId(radarSituationId: string, previousEventCount: number): string {
  return `${radarSituationId}:h:${previousEventCount}`;
}

/** Supporting evidence refIds only — the delta that explains WHY the situation changed, not churn in excluded/context items. */
export function supportingRadarRefIds(entry: Pick<RadarAssessment, "evidence">): string[] {
  return entry.evidence
    .filter((ref) => ref.supportStatus === "SUPPORTING")
    .map((ref) => ref.refId)
    .sort();
}

export function buildRadarHistoryEvent(params: {
  previous: RadarSituationRecord | null;
  assessment: RadarAssessment;
  newLifecycle: RadarLifecycleState;
  occurredAt: string;
  reasonCodes: string[];
  eventSequence: number;
  signalChange?: string | null;
  resolutionReason?: string | null;
  invalidationReason?: string | null;
}): RadarHistoryEvent {
  const { previous, assessment } = params;
  const previousSupporting = previous ? supportingRadarRefIds(previous) : [];
  const newSupporting = supportingRadarRefIds(assessment);
  const previousSet = new Set(previousSupporting);
  const newSet = new Set(newSupporting);

  return {
    eventId: nextRadarEventId(assessment.radarSituationId, params.eventSequence),
    radarSituationId: assessment.radarSituationId,
    occurredAt: params.occurredAt,
    previousLifecycle: previous ? previous.lifecycle : null,
    newLifecycle: params.newLifecycle,
    previousSeverityBand: previous ? previous.severity.band : null,
    newSeverityBand: assessment.severity.band,
    previousSeverityScore: previous ? previous.severity.score : null,
    newSeverityScore: assessment.severity.score,
    previousRelevanceTier: previous ? previous.relevance.tier : null,
    newRelevanceTier: assessment.relevance.tier,
    previousTimeSensitivity: previous ? previous.timeSensitivity : null,
    newTimeSensitivity: assessment.timeSensitivity,
    previousFreshness: previous ? previous.freshness : null,
    newFreshness: assessment.freshness,
    evidenceAdded: newSupporting.filter((refId) => !previousSet.has(refId)),
    evidenceRemoved: previousSupporting.filter((refId) => !newSet.has(refId)),
    signalChange: params.signalChange ?? null,
    reasonCodes: params.reasonCodes,
    resolutionReason: params.resolutionReason ?? null,
    invalidationReason: params.invalidationReason ?? null,
  };
}
