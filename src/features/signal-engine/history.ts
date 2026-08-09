import type {
  SignalAssessment,
  SignalHistoryEvent,
  SignalInvalidationConditionType,
  SignalLifecycleState,
  SignalRecord,
} from "@/features/signal-engine/types";

/**
 * Signal History — immutable and auditable, the LOCKED RULE. This module
 * only ever BUILDS new event values; nothing here (or anywhere else in the
 * engine) mutates or rewrites a previously written event. Event ids are
 * deterministic (`<signalId>:h:<seq>` from the previous record's
 * `historyEventCount`), so identical inputs + identical previous state
 * produce byte-identical history — no random ids, no wall-clock reads.
 *
 * "Wavjor neden fikrini değiştirdi?" is answered by replaying these
 * before/after snapshots, reason codes, and evidence deltas — a
 * deterministic derivation, never an LLM's opinion.
 */

export function nextEventId(signalId: string, previousEventCount: number): string {
  return `${signalId}:h:${previousEventCount}`;
}

/** Supporting evidence refIds only — the delta that explains WHY the signal changed, not churn in excluded/contextual items. */
export function supportingRefIds(assessment: Pick<SignalAssessment, "evidence">): string[] {
  return assessment.evidence
    .filter((ref) => ref.supportStatus === "SUPPORTING")
    .map((ref) => ref.refId)
    .sort();
}

export function buildHistoryEvent(params: {
  previous: SignalRecord | null;
  assessment: SignalAssessment;
  newLifecycle: SignalLifecycleState;
  occurredAt: string;
  reasonCodes: string[];
  eventSequence: number;
  triggeredInvalidationType?: SignalInvalidationConditionType | null;
  closureReasonCode?: string | null;
}): SignalHistoryEvent {
  const { previous, assessment } = params;
  const previousSupporting = previous ? supportingRefIds(previous) : [];
  const newSupporting = supportingRefIds(assessment);
  const previousSet = new Set(previousSupporting);
  const newSet = new Set(newSupporting);

  return {
    eventId: nextEventId(assessment.signalId, params.eventSequence),
    signalId: assessment.signalId,
    occurredAt: params.occurredAt,
    previousLifecycle: previous ? previous.lifecycle : null,
    newLifecycle: params.newLifecycle,
    previousDirection: previous ? previous.direction : null,
    newDirection: assessment.direction,
    previousStrengthScore: previous ? previous.strength.score : null,
    newStrengthScore: assessment.strength.score,
    previousStrengthBand: previous ? previous.strength.band : null,
    newStrengthBand: assessment.strength.band,
    previousActionDirection: previous ? previous.actionDirection : null,
    newActionDirection: assessment.actionDirection,
    previousTimeHorizon: previous ? previous.timeHorizon : null,
    newTimeHorizon: assessment.timeHorizon,
    reasonCodes: params.reasonCodes,
    evidenceAdded: newSupporting.filter((refId) => !previousSet.has(refId)),
    evidenceRemoved: previousSupporting.filter((refId) => !newSet.has(refId)),
    triggeredInvalidationType: params.triggeredInvalidationType ?? null,
    closure: params.closureReasonCode ? { reasonCode: params.closureReasonCode } : null,
  };
}
