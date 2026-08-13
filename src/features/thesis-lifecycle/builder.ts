import {
  appendMaterialUpdate,
  causeChangedMaterially,
  interpretThesisState,
} from "@/features/thesis-lifecycle/interpreter";
import type { ThesisInterpretationAssessment } from "@/features/thesis-lifecycle/interpreter";
import { deriveThesisHorizon } from "@/features/thesis-lifecycle/horizon";
import type { ThesisSnapshot } from "@/features/thesis-lifecycle/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Phase 4 — the ONLY place `RadarSituationRecord.thesis` is ever written.
 * Radar's own `lifecycle.ts`/`assessment.ts` remain completely untouched;
 * this is a pure post-processing pass over `evaluateRadarEngine()`'s already-
 * decided output, called once by `radar-engine/service.ts` right before
 * persistence.
 *
 * Why no second `assessRadar()` pass is needed for Phase 4N ("material
 * update without a lifecycle transition"): `applyRadarLifecycle()`'s own
 * "stable, no meaningful change" branch (see `lifecycle.ts`) still builds a
 * FRESH record via `toRecord(enrichedAssessment, ...)` — a new object
 * carrying this run's freshly-recomputed `cause` — and that record IS
 * included in `evaluateRadarEngine()`'s returned `records` array (it only
 * skips records that are reference-identical to `previous`, which happens
 * only for genuinely untouched dormant/omitted situations). So every record
 * this function receives already carries the current run's real cause read;
 * comparing it against the previous persisted thesis's cause below is
 * sufficient to detect a material cause-only update without any extra I/O
 * or a second synchronous engine pass.
 *
 * Only `records` (the CHANGED/created subset `evaluateRadarEngine()`
 * returns) are processed — situations left completely untouched this run
 * keep whatever `thesis` they already had from their last persisted write,
 * which is exactly correct: nothing new happened, so nothing about the
 * thesis should change either.
 */

function toAssessment(record: RadarSituationRecord): ThesisInterpretationAssessment {
  return {
    severity: record.severity,
    evidenceQuality: record.evidenceQuality,
    freshness: record.freshness,
    isSimulated: record.isSimulated,
    provenance: record.provenance,
    direction: record.direction,
    signalLink: record.signalLink,
    cause: record.cause,
  };
}

function attachThesis(
  record: RadarSituationRecord,
  previous: RadarSituationRecord | null,
  evaluatedAt: string,
): RadarSituationRecord {
  const previousThesis = previous?.thesis ?? null;
  const interpretation = interpretThesisState({
    previousRadarLifecycle: previous?.lifecycle ?? null,
    newRadarLifecycle: record.lifecycle,
    assessment: toAssessment(record),
    previousThesis,
  });

  if (interpretation.state === null) {
    return { ...record, thesis: null };
  }

  const reopened = interpretation.reasonCodes.includes("thesis:reopened");
  const stateUnchanged =
    previousThesis !== null && !reopened && previousThesis.state === interpretation.state;

  // Phase 4N — same thesis state as last run (no genuine transition) but
  // the cause read moved materially: record it as a bounded material
  // update rather than silently overwriting `cause`, without forcing this
  // into a full state transition (`state`/`sinceAt` stay untouched).
  if (stateUnchanged && causeChangedMaterially(previousThesis!.cause, record.cause)) {
    return {
      ...record,
      thesis: appendMaterialUpdate(
        previousThesis!,
        evaluatedAt,
        record.cause,
        interpretation.confirmationScore,
      ),
    };
  }

  // Final Production Wiring Phase — `previousState` follows the exact same
  // "sticky until the next genuine transition" rule as `sinceAt` above: on
  // an unchanged run it carries forward whatever was already persisted; on
  // a genuine transition it becomes the real prior state; a reopened or
  // first-ever thesis has no honest prior state to report.
  const previousState = stateUnchanged
    ? (previousThesis?.previousState ?? null)
    : reopened
      ? null
      : (previousThesis?.state ?? null);

  const thesis: ThesisSnapshot = {
    state: interpretation.state,
    sinceAt: stateUnchanged ? previousThesis!.sinceAt : evaluatedAt,
    previousState,
    reasonCodes: interpretation.reasonCodes,
    confirmationScore: interpretation.confirmationScore,
    horizon: deriveThesisHorizon(record.summaryFacts),
    cause: record.cause,
    materialUpdates: reopened ? [] : (previousThesis?.materialUpdates ?? []),
  };
  return { ...record, thesis };
}

/**
 * Attaches `thesis` to every record `evaluateRadarEngine()` decided to
 * change/create this run. `previousRecords` is the SAME array
 * `radar-engine/service.ts` already loaded for `evaluateRadarEngine()`
 * itself — passed again here so each record's thesis can be compared
 * against its own prior persisted thesis snapshot.
 */
export function applyThesisLifecycle(
  records: RadarSituationRecord[],
  previousRecords: RadarSituationRecord[],
  evaluatedAt: string,
): RadarSituationRecord[] {
  const previousById = new Map(previousRecords.map((r) => [r.radarSituationId, r]));
  return records.map((record) =>
    attachThesis(record, previousById.get(record.radarSituationId) ?? null, evaluatedAt),
  );
}
