import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { assessRadar } from "@/features/radar-engine/assessment";
import { buildSignalChangeEvidence } from "@/features/radar-engine/evidence";
import {
  newestLiveEvidenceAgeHours,
  EVIDENCE_STALE_AFTER_HOURS,
} from "@/features/radar-engine/freshness";
import { buildRadarHistoryEvent } from "@/features/radar-engine/history";
import { opposedIdentityKey } from "@/features/radar-engine/identity";
import { computeRadarRouting } from "@/features/radar-engine/routing";
import type {
  RadarAssessment,
  RadarEngineInput,
  RadarEvaluationResult,
  RadarHistoryEvent,
  RadarLifecycleState,
  RadarNoveltyState,
  RadarSeverityBand,
  RadarSignalLink,
  RadarSituationRecord,
} from "@/features/radar-engine/types";

/**
 * Radar lifecycle — the same real situation EVOLVES; noise never spawns a
 * new situation or a new history event.
 *
 * Presence-time transitions (situation assessed this run):
 * - no previous record → NEW (`situation-detected`).
 * - previous RESOLVED/INVALIDATED + live evidence again → NEW
 *   (`situation-reopened`, same id — one situation per real development).
 * - material severity move (band change or score Δ ≥
 *   `MATERIAL_SEVERITY_SCORE_DELTA`) → STRENGTHENING / WEAKENING.
 * - relevance-tier / time-sensitivity / material Signal change →
 *   stays/becomes ACTIVE with a history event naming what changed.
 * - genuinely new supporting evidence alone → CONFIRMING_EVIDENCE novelty +
 *   one history event carrying the evidence delta; no lifecycle change.
 * - NEW with nothing material → ACTIVE (`stabilized`, one event ever).
 * - otherwise: state refreshed, NO history event (`NO_MEANINGFUL_CHANGE` —
 *   the anti-spam foundation: "yeni bilgi yoksa sessiz kalır").
 *
 * Absence-time rules (situation NOT in this run's input) — the locked
 * trust rules:
 * - UPSTREAM OMISSION ≠ RESOLVED, MISSING INPUT ≠ RESOLVED, PROVIDER
 *   FAILURE ≠ RESOLVED, TIME WITHOUT RECONFIRMATION ≠ RESOLVED, STALE
 *   EVIDENCE ≠ RESOLVED. None of these are evidence that the real-world
 *   situation ended — they only describe Wavjor's own ability to observe
 *   it. A situation absent from this run's input is therefore PRESERVED
 *   UNTOUCHED unless one of the two genuinely evidentiary rules below
 *   fires.
 * - a live OPPOSITE-direction counterpart of the same underlying subject →
 *   INVALIDATED (genuine contradiction: NEW evidence demonstrates the
 *   previous context is no longer valid — never interchangeable with
 *   RESOLVED, which would mean the situation naturally ended).
 * - stored evidence crossing `EVIDENCE_STALE_AFTER_HOURS` → freshness
 *   degrades to STALE once (honest "update-stale"/"unobserved" state:
 *   Wavjor no longer has fresh enough evidence to claim the current state
 *   with confidence). This blocks Notification Center and push delivery
 *   fail-closed via `routing.ts`, but is a TRUST fact, not a truth claim —
 *   lifecycle is left unchanged, and repeated absent scans after the
 *   one-time degrade produce no further history events.
 *
 * PRE-FREEZE FIX — no automatic RESOLVED path exists in V1. A previous
 * revision auto-RESOLVED a situation whose evidence had aged past a fixed
 * threshold with zero reconfirmation; that conflated "Wavjor hasn't seen
 * new evidence" with "the real-world situation ended," which is exactly
 * the trust violation this fix removes. Unlike the (frozen) Signal
 * Engine — a financial assessment that legitimately treats stale critical
 * evidence as invalidating its own conclusion — Radar tracks a real-world
 * situation, and a lack of fresh evidence never proves that situation is
 * over. RESOLVED remains a fully supported lifecycle state (dormant/
 * reopen semantics below apply to it identically to INVALIDATED) for a
 * future phase that can supply genuine completion evidence (e.g. an
 * explicit event-completion fact, or a measurable condition deterministically
 * returning below its material threshold) — V1 simply has no upstream fact
 * that proves this yet, and per this phase's own trust rules a situation
 * without genuine resolution evidence must stay ACTIVE/STALE rather than
 * be force-closed.
 */

export const MATERIAL_SEVERITY_SCORE_DELTA = 15;

const ACTIVE_FAMILY: ReadonlySet<RadarLifecycleState> = new Set([
  "NEW",
  "ACTIVE",
  "STRENGTHENING",
  "WEAKENING",
]);

const SEVERITY_RANK: Record<RadarSeverityBand, number> = {
  NORMAL: 0,
  IMPORTANT: 1,
  CRITICAL: 2,
};

/** Live supporting evidence exists — the predicate for creation/reopening. */
function hasLiveSupport(entry: Pick<RadarAssessment, "evidence">): boolean {
  return entry.evidence.some(
    (ref) =>
      ref.supportStatus === "SUPPORTING" &&
      isEvidentiaryProvenance(ref.provenance) &&
      !ref.isSimulated,
  );
}

/**
 * A MATERIAL Signal change: lifecycle, direction, or strength band moved.
 * A small score wobble within the same band is deliberately NOT material —
 * no Radar history spam from Signal noise.
 */
export function detectSignalChange(
  previous: RadarSignalLink | null,
  current: RadarSignalLink | null,
): string | null {
  if (!previous || !current) return null;
  const parts: string[] = [];
  if (previous.lifecycle !== current.lifecycle) {
    parts.push(`signal:lifecycle=${previous.lifecycle}->${current.lifecycle}`);
  }
  if (previous.direction !== current.direction) {
    parts.push(`signal:direction=${previous.direction}->${current.direction}`);
  }
  if (previous.strengthBand !== current.strengthBand) {
    parts.push(`signal:strengthBand=${previous.strengthBand}->${current.strengthBand}`);
  }
  return parts.length > 0 ? parts.join(";") : null;
}

function toRecord(
  assessment: RadarAssessment,
  fields: {
    lifecycle: RadarLifecycleState;
    novelty: RadarNoveltyState;
    firstDetectedAt: string;
    lastChangedAt: string;
    lastObservedAt: string;
    createdAt: string;
    updatedAt: string;
    historyEventCount: number;
  },
): RadarSituationRecord {
  return { ...assessment, ...fields };
}

export function applyRadarLifecycle(
  previous: RadarSituationRecord | null,
  assessment: RadarAssessment,
  evaluatedAt: string,
): { record: RadarSituationRecord; historyEvents: RadarHistoryEvent[] } {
  // First sighting of this real situation.
  if (!previous) {
    const event = buildRadarHistoryEvent({
      previous: null,
      assessment,
      newLifecycle: "NEW",
      occurredAt: evaluatedAt,
      reasonCodes: ["lifecycle:situation-detected"],
      eventSequence: 0,
    });
    return {
      record: toRecord(assessment, {
        lifecycle: "NEW",
        novelty: "FIRST_DETECTION",
        firstDetectedAt: evaluatedAt,
        lastChangedAt: evaluatedAt,
        lastObservedAt: evaluatedAt,
        createdAt: evaluatedAt,
        updatedAt: evaluatedAt,
        historyEventCount: 1,
      }),
      historyEvents: [event],
    };
  }

  // Dormant terminal states: reopen only on live evidence, else untouched.
  if (!ACTIVE_FAMILY.has(previous.lifecycle)) {
    if (!hasLiveSupport(assessment)) {
      return { record: previous, historyEvents: [] };
    }
    const event = buildRadarHistoryEvent({
      previous,
      assessment,
      newLifecycle: "NEW",
      occurredAt: evaluatedAt,
      reasonCodes: ["lifecycle:situation-reopened"],
      eventSequence: previous.historyEventCount,
    });
    return {
      record: toRecord(assessment, {
        lifecycle: "NEW",
        novelty: "MATERIAL_CHANGE",
        firstDetectedAt: previous.firstDetectedAt,
        lastChangedAt: evaluatedAt,
        lastObservedAt: evaluatedAt,
        createdAt: previous.createdAt,
        updatedAt: evaluatedAt,
        historyEventCount: previous.historyEventCount + 1,
      }),
      historyEvents: [event],
    };
  }

  // Active family: material-change comparison.
  const signalChange = detectSignalChange(previous.signalLink, assessment.signalLink);
  const enrichedAssessment: RadarAssessment =
    signalChange && assessment.signalLink
      ? {
          ...assessment,
          evidence: [
            ...assessment.evidence,
            buildSignalChangeEvidence(assessment.signalLink, signalChange),
          ],
        }
      : assessment;

  const scoreDelta = assessment.severity.score - previous.severity.score;
  const bandDelta = SEVERITY_RANK[assessment.severity.band] - SEVERITY_RANK[previous.severity.band];
  const strengthened = scoreDelta >= MATERIAL_SEVERITY_SCORE_DELTA || bandDelta > 0;
  const weakened = scoreDelta <= -MATERIAL_SEVERITY_SCORE_DELTA || bandDelta < 0;
  const tierChanged = assessment.relevance.tier !== previous.relevance.tier;
  const urgencyChanged = assessment.timeSensitivity !== previous.timeSensitivity;

  const previousSupporting = new Set(
    previous.evidence.filter((ref) => ref.supportStatus === "SUPPORTING").map((ref) => ref.refId),
  );
  const newSupporting = assessment.evidence
    .filter((ref) => ref.supportStatus === "SUPPORTING")
    .map((ref) => ref.refId);
  const evidenceChanged =
    newSupporting.length !== previousSupporting.size ||
    newSupporting.some((refId) => !previousSupporting.has(refId));

  const changeReasons: string[] = [];
  if (strengthened) changeReasons.push("lifecycle:severity-increased-materially");
  if (weakened) changeReasons.push("lifecycle:severity-decreased-materially");
  if (tierChanged) changeReasons.push("lifecycle:relevance-tier-changed");
  if (urgencyChanged) changeReasons.push("lifecycle:time-sensitivity-changed");
  if (signalChange) changeReasons.push("lifecycle:signal-materially-changed");
  if (evidenceChanged) changeReasons.push("lifecycle:supporting-evidence-changed");

  let newLifecycle: RadarLifecycleState;
  let novelty: RadarNoveltyState;
  if (strengthened) {
    newLifecycle = "STRENGTHENING";
    novelty = "MATERIAL_CHANGE";
  } else if (weakened) {
    newLifecycle = "WEAKENING";
    novelty = "MATERIAL_CHANGE";
  } else if (tierChanged || urgencyChanged || signalChange) {
    newLifecycle = "ACTIVE";
    novelty = "MATERIAL_CHANGE";
  } else if (evidenceChanged) {
    newLifecycle = previous.lifecycle === "NEW" ? "ACTIVE" : previous.lifecycle;
    novelty = "CONFIRMING_EVIDENCE";
  } else if (previous.lifecycle === "NEW") {
    newLifecycle = "ACTIVE";
    novelty = "NO_MEANINGFUL_CHANGE";
    changeReasons.push("lifecycle:stabilized");
  } else {
    // Below every threshold: refresh current state, keep the lifecycle
    // label, write NO history event.
    return {
      record: toRecord(enrichedAssessment, {
        lifecycle: previous.lifecycle,
        novelty: "NO_MEANINGFUL_CHANGE",
        firstDetectedAt: previous.firstDetectedAt,
        lastChangedAt: previous.lastChangedAt,
        lastObservedAt: hasLiveSupport(assessment) ? evaluatedAt : previous.lastObservedAt,
        createdAt: previous.createdAt,
        updatedAt: evaluatedAt,
        historyEventCount: previous.historyEventCount,
      }),
      historyEvents: [],
    };
  }

  const event = buildRadarHistoryEvent({
    previous,
    assessment: enrichedAssessment,
    newLifecycle,
    occurredAt: evaluatedAt,
    reasonCodes: changeReasons,
    eventSequence: previous.historyEventCount,
    signalChange,
  });
  return {
    record: toRecord(enrichedAssessment, {
      lifecycle: newLifecycle,
      novelty,
      firstDetectedAt: previous.firstDetectedAt,
      lastChangedAt: evaluatedAt,
      lastObservedAt: hasLiveSupport(assessment) ? evaluatedAt : previous.lastObservedAt,
      createdAt: previous.createdAt,
      updatedAt: evaluatedAt,
      historyEventCount: previous.historyEventCount + 1,
    }),
    historyEvents: [event],
  };
}

/**
 * The full pure evaluation. Assesses every canonical identity in the
 * input, resolves lifecycle against previous records, and applies the
 * absence-time trust rules (see module doc comment). Returns ONLY records/
 * events this evaluation changed or created; untouched records (preserved
 * omissions, dormant terminals) are omitted. Deterministic: same input +
 * same previous records + same `evaluatedAt` → identical output.
 */
export function evaluateRadarEngine(
  input: RadarEngineInput,
  previousRecords: RadarSituationRecord[],
): RadarEvaluationResult {
  const assessments = assessRadar(input);
  const previousById = new Map(previousRecords.map((record) => [record.radarSituationId, record]));
  const assessedIds = new Set(assessments.map((assessment) => assessment.radarSituationId));

  // Identities present THIS run with live support — contradiction lookups.
  const liveIdentities = new Set(
    assessments.filter((assessment) => hasLiveSupport(assessment)).map((a) => a.identityKey),
  );

  const records: RadarSituationRecord[] = [];
  const historyEvents: RadarHistoryEvent[] = [];

  for (const assessment of assessments) {
    const previous = previousById.get(assessment.radarSituationId) ?? null;
    const { record, historyEvents: events } = applyRadarLifecycle(
      previous,
      assessment,
      input.evaluatedAt,
    );
    if (record === previous) continue;
    records.push(record);
    historyEvents.push(...events);
  }

  const missing = previousRecords
    .filter(
      (record) => !assessedIds.has(record.radarSituationId) && ACTIVE_FAMILY.has(record.lifecycle),
    )
    .sort((a, b) => a.radarSituationId.localeCompare(b.radarSituationId));

  for (const previous of missing) {
    // Genuine contradiction: a live opposite-direction counterpart of the
    // same underlying subject exists this run → the previous context is no
    // longer valid.
    const opposed = opposedIdentityKey(previous.identityKey);
    if (opposed && liveIdentities.has(opposed)) {
      const invalidated: RadarSituationRecord = {
        ...previous,
        lifecycle: "INVALIDATED",
        novelty: "MATERIAL_CHANGE",
        reasonCodes: [...previous.reasonCodes, "lifecycle:contradicted-by-opposite-evidence"],
        lastChangedAt: input.evaluatedAt,
        updatedAt: input.evaluatedAt,
        historyEventCount: previous.historyEventCount + 1,
      };
      historyEvents.push(
        buildRadarHistoryEvent({
          previous,
          assessment: previous,
          newLifecycle: "INVALIDATED",
          occurredAt: input.evaluatedAt,
          reasonCodes: ["lifecycle:contradicted-by-opposite-evidence"],
          eventSequence: previous.historyEventCount,
          invalidationReason: "contradicted-by-opposite-direction-evidence",
        }),
      );
      records.push(invalidated);
      continue;
    }

    const age = newestLiveEvidenceAgeHours(previous.evidence, input.evaluatedAt);

    // Stored evidence crossed the stale threshold → degrade freshness ONCE
    // (honest update-stale/unobserved state, delivery blocked fail-closed),
    // lifecycle unchanged. This is a TRUST fact, never a truth claim — see
    // the module doc comment: time without reconfirmation is explicitly
    // NOT resolution evidence.
    if (age !== null && age > EVIDENCE_STALE_AFTER_HOURS && previous.freshness !== "STALE") {
      const stale: RadarSituationRecord = {
        ...previous,
        freshness: "STALE",
        freshnessReasons: [`freshness:newest-live-evidence-age-hours=${Math.round(age * 10) / 10}`],
        routing: computeRadarRouting({
          severityBand: previous.severity.band,
          timeSensitivity: previous.timeSensitivity,
          freshness: "STALE",
          provenance: previous.provenance,
          isSimulated: previous.isSimulated,
        }),
        novelty: "NO_MEANINGFUL_CHANGE",
        updatedAt: input.evaluatedAt,
        historyEventCount: previous.historyEventCount + 1,
      };
      historyEvents.push(
        buildRadarHistoryEvent({
          previous,
          assessment: stale,
          newLifecycle: previous.lifecycle,
          occurredAt: input.evaluatedAt,
          reasonCodes: ["lifecycle:update-stale"],
          eventSequence: previous.historyEventCount,
        }),
      );
      records.push(stale);
      continue;
    }

    // Everything else — omission, provider failure, missing data, time
    // passing without reconfirmation, or evidence already marked STALE
    // last run — is preserved untouched. None of these are evidence that
    // the real-world situation ended or was contradicted.
  }

  return { records, historyEvents, evaluatedAt: input.evaluatedAt };
}
