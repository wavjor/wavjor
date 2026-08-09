import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { assessSignals } from "@/features/signal-engine/assessment";
import { buildHistoryEvent, nextEventId } from "@/features/signal-engine/history";
import type {
  SignalAssessment,
  SignalEngineInput,
  SignalEvaluationResult,
  SignalHistoryEvent,
  SignalInvalidationConditionType,
  SignalLifecycleState,
  SignalRecord,
  SignalStrengthBand,
} from "@/features/signal-engine/types";

/**
 * Lifecycle — the same active signal/entity EVOLVES; inputs moving
 * slightly never spawn a new signal or a new history event.
 *
 * Transition rules (all deterministic, previous state vs new assessment):
 * - no previous record → NEW (`signal-created`).
 * - previous INVALIDATED/CLOSED + assessment eligible again → NEW
 *   (`signal-reopened`, same signalId — one signal per entity, always).
 * - previous INVALIDATED/CLOSED + still not eligible → untouched (dormant,
 *   no update, no event).
 * - active-family previous (NEW/ACTIVE/STRENGTHENING/WEAKENING):
 *   - direction reversal (POSITIVE↔NEGATIVE) → INVALIDATED; if a live
 *     opposite-direction event drove it, the matching VERIFIED_*_EVENT
 *     condition is recorded as triggered.
 *   - no longer eligible: freshness STALE → INVALIDATED
 *     (CRITICAL_EVIDENCE_STALE triggered — fail closed); otherwise →
 *     CLOSED (`insufficient-evidence`).
 *   - material strength move (score Δ ≥ `MATERIAL_STRENGTH_SCORE_DELTA`
 *     or band change) → STRENGTHENING / WEAKENING.
 *   - direction/action/horizon change without a material strength move →
 *     stays/becomes ACTIVE, with a history event naming what changed.
 *   - NEW with no material change → ACTIVE (`stabilized`, one event ever).
 *   - otherwise: current state refreshed (evidence/updatedAt), lifecycle
 *     kept, NO history event — noise below every threshold is invisible
 *     to history. STRENGTHENING/WEAKENING are sticky labels of the last
 *     material move until the next one.
 */

export const MATERIAL_STRENGTH_SCORE_DELTA = 15;

const ACTIVE_FAMILY: ReadonlySet<SignalLifecycleState> = new Set([
  "NEW",
  "ACTIVE",
  "STRENGTHENING",
  "WEAKENING",
]);

const BAND_RANK: Record<SignalStrengthBand, number> = {
  NONE: 0,
  WEAK: 1,
  MODERATE: 2,
  STRONG: 3,
};

/** Whether this evaluation's evidence sustains a live signal — the compliance gate's own re-derived verdict, never a separate check that could drift from it. */
function sustains(assessment: SignalAssessment): boolean {
  return assessment.compliance.actionEligible;
}

function isReversal(previous: SignalRecord, assessment: SignalAssessment): boolean {
  return (
    (previous.direction === "POSITIVE" && assessment.direction === "NEGATIVE") ||
    (previous.direction === "NEGATIVE" && assessment.direction === "POSITIVE")
  );
}

/** The VERIFIED_*_EVENT condition actually triggered by a reversal, when a live event in the new direction exists in supporting evidence — otherwise the reversal is evidence-driven but not event-attributed (`null`). */
function reversalTrigger(assessment: SignalAssessment): SignalInvalidationConditionType | null {
  const hasEventInNewDirection = assessment.evidence.some(
    (ref) =>
      ref.supportStatus === "SUPPORTING" &&
      ref.situationType === "COMPANY_EVENT" &&
      isEvidentiaryProvenance(ref.provenance) &&
      !ref.isSimulated &&
      ref.direction === assessment.direction,
  );
  if (!hasEventInNewDirection) return null;
  return assessment.direction === "NEGATIVE"
    ? "VERIFIED_NEGATIVE_EVENT"
    : "VERIFIED_POSITIVE_EVENT";
}

function toRecord(
  assessment: SignalAssessment,
  lifecycle: SignalLifecycleState,
  createdAt: string,
  updatedAt: string,
  historyEventCount: number,
): SignalRecord {
  return { ...assessment, lifecycle, createdAt, updatedAt, historyEventCount };
}

export function applyLifecycle(
  previous: SignalRecord | null,
  assessment: SignalAssessment,
  evaluatedAt: string,
): { record: SignalRecord; historyEvents: SignalHistoryEvent[] } {
  // First sighting of this entity.
  if (!previous) {
    const event = buildHistoryEvent({
      previous: null,
      assessment,
      newLifecycle: "NEW",
      occurredAt: evaluatedAt,
      reasonCodes: ["lifecycle:signal-created"],
      eventSequence: 0,
    });
    return {
      record: toRecord(assessment, "NEW", evaluatedAt, evaluatedAt, 1),
      historyEvents: [event],
    };
  }

  // Dormant terminal states.
  if (!ACTIVE_FAMILY.has(previous.lifecycle)) {
    if (!sustains(assessment)) {
      return { record: previous, historyEvents: [] };
    }
    const event = buildHistoryEvent({
      previous,
      assessment,
      newLifecycle: "NEW",
      occurredAt: evaluatedAt,
      reasonCodes: ["lifecycle:signal-reopened"],
      eventSequence: previous.historyEventCount,
    });
    return {
      record: toRecord(
        assessment,
        "NEW",
        previous.createdAt,
        evaluatedAt,
        previous.historyEventCount + 1,
      ),
      historyEvents: [event],
    };
  }

  // Active family: reversal first — the strongest possible change.
  if (isReversal(previous, assessment)) {
    const trigger = reversalTrigger(assessment);
    const event = buildHistoryEvent({
      previous,
      assessment,
      newLifecycle: "INVALIDATED",
      occurredAt: evaluatedAt,
      reasonCodes: ["lifecycle:direction-reversed"],
      eventSequence: previous.historyEventCount,
      triggeredInvalidationType: trigger,
    });
    return {
      record: toRecord(
        assessment,
        "INVALIDATED",
        previous.createdAt,
        evaluatedAt,
        previous.historyEventCount + 1,
      ),
      historyEvents: [event],
    };
  }

  // No longer eligible: stale evidence invalidates (fail closed), missing
  // evidence closes.
  if (!sustains(assessment)) {
    const stale = assessment.freshness === "STALE";
    const event = buildHistoryEvent({
      previous,
      assessment,
      newLifecycle: stale ? "INVALIDATED" : "CLOSED",
      occurredAt: evaluatedAt,
      reasonCodes: stale
        ? ["lifecycle:critical-evidence-stale"]
        : ["lifecycle:evidence-no-longer-sufficient"],
      eventSequence: previous.historyEventCount,
      triggeredInvalidationType: stale ? "CRITICAL_EVIDENCE_STALE" : null,
      closureReasonCode: stale ? null : "insufficient-evidence",
    });
    return {
      record: toRecord(
        assessment,
        stale ? "INVALIDATED" : "CLOSED",
        previous.createdAt,
        evaluatedAt,
        previous.historyEventCount + 1,
      ),
      historyEvents: [event],
    };
  }

  // Material-change comparison.
  const scoreDelta = assessment.strength.score - previous.strength.score;
  const bandDelta = BAND_RANK[assessment.strength.band] - BAND_RANK[previous.strength.band];
  const strengthened = scoreDelta >= MATERIAL_STRENGTH_SCORE_DELTA || bandDelta > 0;
  const weakened = scoreDelta <= -MATERIAL_STRENGTH_SCORE_DELTA || bandDelta < 0;
  const directionChanged = assessment.direction !== previous.direction;
  const actionChanged = assessment.actionDirection !== previous.actionDirection;
  const horizonChanged = assessment.timeHorizon !== previous.timeHorizon;

  const changeReasons: string[] = [];
  if (strengthened) changeReasons.push("lifecycle:strength-increased-materially");
  if (weakened) changeReasons.push("lifecycle:strength-decreased-materially");
  if (directionChanged) changeReasons.push("lifecycle:direction-changed");
  if (actionChanged) changeReasons.push("lifecycle:action-direction-changed");
  if (horizonChanged) changeReasons.push("lifecycle:time-horizon-changed");

  let newLifecycle: SignalLifecycleState;
  if (strengthened) newLifecycle = "STRENGTHENING";
  else if (weakened) newLifecycle = "WEAKENING";
  else if (changeReasons.length > 0) newLifecycle = "ACTIVE";
  else if (previous.lifecycle === "NEW") {
    newLifecycle = "ACTIVE";
    changeReasons.push("lifecycle:stabilized");
  } else {
    // Below every materiality threshold: refresh current state, keep the
    // lifecycle label, write NO history event.
    return {
      record: toRecord(
        assessment,
        previous.lifecycle,
        previous.createdAt,
        evaluatedAt,
        previous.historyEventCount,
      ),
      historyEvents: [],
    };
  }

  const event = buildHistoryEvent({
    previous,
    assessment,
    newLifecycle,
    occurredAt: evaluatedAt,
    reasonCodes: changeReasons,
    eventSequence: previous.historyEventCount,
  });
  return {
    record: toRecord(
      assessment,
      newLifecycle,
      previous.createdAt,
      evaluatedAt,
      previous.historyEventCount + 1,
    ),
    historyEvents: [event],
  };
}

/**
 * The full pure evaluation: assess every candidate from the input, resolve
 * lifecycle against previous records, and close active signals whose
 * entity produced no assessment this run (its situations vanished from the
 * input — fail closed: an unevaluated signal must not stay presented as
 * active). Returns ONLY records/events this evaluation changed or created;
 * untouched dormant records are omitted. Deterministic: same input + same
 * previous records + same `evaluatedAt` → identical output.
 */
export function evaluateSignalEngine(
  input: SignalEngineInput,
  previousRecords: SignalRecord[],
): SignalEvaluationResult {
  const assessments = assessSignals(input);
  const previousById = new Map(previousRecords.map((record) => [record.signalId, record]));
  const assessedIds = new Set(assessments.map((assessment) => assessment.signalId));

  const records: SignalRecord[] = [];
  const historyEvents: SignalHistoryEvent[] = [];

  for (const assessment of assessments) {
    const { record, historyEvents: events } = applyLifecycle(
      previousById.get(assessment.signalId) ?? null,
      assessment,
      input.evaluatedAt,
    );
    records.push(record);
    historyEvents.push(...events);
  }

  const missing = previousRecords
    .filter((record) => !assessedIds.has(record.signalId) && ACTIVE_FAMILY.has(record.lifecycle))
    .sort((a, b) => a.signalId.localeCompare(b.signalId));

  for (const previous of missing) {
    const closedRecord: SignalRecord = {
      ...previous,
      lifecycle: "CLOSED",
      actionDirection: "INSUFFICIENT_EVIDENCE",
      actionReasons: [...previous.actionReasons, "action:entity-not-evaluated-this-run"],
      compliance: {
        actionEligible: false,
        reasons: ["compliance:entity-not-evaluated-this-run"],
      },
      updatedAt: input.evaluatedAt,
      historyEventCount: previous.historyEventCount + 1,
    };
    historyEvents.push({
      eventId: nextEventId(previous.signalId, previous.historyEventCount),
      signalId: previous.signalId,
      occurredAt: input.evaluatedAt,
      previousLifecycle: previous.lifecycle,
      newLifecycle: "CLOSED",
      previousDirection: previous.direction,
      newDirection: previous.direction,
      previousStrengthScore: previous.strength.score,
      newStrengthScore: previous.strength.score,
      previousStrengthBand: previous.strength.band,
      newStrengthBand: previous.strength.band,
      previousActionDirection: previous.actionDirection,
      newActionDirection: closedRecord.actionDirection,
      previousTimeHorizon: previous.timeHorizon,
      newTimeHorizon: previous.timeHorizon,
      reasonCodes: ["lifecycle:entity-not-evaluated-this-run"],
      evidenceAdded: [],
      evidenceRemoved: [],
      triggeredInvalidationType: null,
      closure: { reasonCode: "entity-not-evaluated-this-run" },
    });
    records.push(closedRecord);
  }

  return { records, historyEvents, evaluatedAt: input.evaluatedAt };
}
