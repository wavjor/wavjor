import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { FusedSituation } from "@/features/intelligence-fusion/types";
import { ageInHours, EVIDENCE_STALE_AFTER_HOURS } from "@/features/signal-engine/freshness";
import {
  findCauseAttributionForSituation,
  toCauseSnapshot,
} from "@/features/cause-attribution/builder";
import type { CauseAttributionResult, CauseSnapshot } from "@/features/cause-attribution/types";
import type {
  SignalEvidenceRef,
  SignalEvidenceSupportStatus,
} from "@/features/signal-engine/types";

/**
 * Evidence extraction — maps already-built `FusedSituation`s onto bounded
 * `SignalEvidenceRef`s for one asset. Nothing is recomputed: direction,
 * importance, confidence, provenance, and timestamps are copied VERBATIM
 * from the situation (never re-derived or upgraded), and each ref's
 * `supportStatus` records exactly why it did or did not count — the
 * fail-closed classification every downstream module (direction, strength,
 * compliance) relies on.
 */

/** Hard ceiling on refs carried per signal — Fusion already caps situations at `MAX_FUSED_SITUATIONS`, this is a second bound so the contract stays small even if that changes. */
export const MAX_EVIDENCE_REFS_PER_SIGNAL = 12;

/**
 * The asset symbols eligible for a signal this run: every distinct,
 * non-null `primaryEntity` across situations — uppercase, sorted. An asset
 * that only ever appears in a sector/market situation's `affectedAssets`
 * does NOT get its own signal (that would fan one sector move out into
 * dozens of thin signals); those situations instead contribute CONTEXTUAL
 * evidence to assets that do anchor a situation.
 */
export function collectAssetCandidates(situations: FusedSituation[]): string[] {
  const symbols = new Set<string>();
  for (const situation of situations) {
    if (situation.primaryEntity) symbols.add(situation.primaryEntity.toUpperCase());
  }
  return Array.from(symbols).sort();
}

function classifySupport(
  situation: FusedSituation,
  evaluatedAt: string,
): { supportStatus: SignalEvidenceSupportStatus; reasonCode: string } {
  // The Critical Data Integrity Rule first: non-evidentiary provenance can
  // never support anything, no matter how fresh or directional it is.
  if (!isEvidentiaryProvenance(situation.provenance) || situation.isSimulated) {
    return {
      supportStatus: "EXCLUDED_PROVENANCE",
      reasonCode: "excluded:non-evidentiary-provenance",
    };
  }

  const age = ageInHours(situation.observedAt, evaluatedAt);
  if (age === null) {
    // Unparseable timestamp — fail closed: cannot prove currency.
    return { supportStatus: "EXCLUDED_STALE", reasonCode: "excluded:unparseable-observed-at" };
  }
  if (age > EVIDENCE_STALE_AFTER_HOURS) {
    return { supportStatus: "EXCLUDED_STALE", reasonCode: "excluded:stale-evidence" };
  }

  if (situation.direction === "UNKNOWN") {
    return { supportStatus: "NON_DIRECTIONAL", reasonCode: "context:no-directional-read" };
  }

  return { supportStatus: "SUPPORTING", reasonCode: "supporting:live-fresh-directional" };
}

const SUPPORT_STATUS_ORDER: Record<SignalEvidenceSupportStatus, number> = {
  SUPPORTING: 0,
  NON_DIRECTIONAL: 1,
  EXCLUDED_STALE: 2,
  EXCLUDED_PROVENANCE: 3,
};

/**
 * All evidence refs for one asset, deterministically ordered (supporting
 * first, then primary before contextual, then situation id) and capped.
 * The cap keeps supporting evidence preferentially — an excluded mock item
 * can never displace a live supporting one.
 */
export function buildEvidenceRefs(
  symbol: string,
  situations: FusedSituation[],
  evaluatedAt: string,
): SignalEvidenceRef[] {
  const refs: SignalEvidenceRef[] = [];
  for (const situation of situations) {
    const isPrimary = situation.primaryEntity?.toUpperCase() === symbol;
    const isContextual = !isPrimary && situation.affectedAssets.includes(symbol);
    if (!isPrimary && !isContextual) continue;

    const { supportStatus, reasonCode } = classifySupport(situation, evaluatedAt);
    refs.push({
      refId: situation.id,
      situationType: situation.situationType,
      subjectKey: situation.subjectKey,
      direction: situation.direction,
      importanceBand: situation.importance.band,
      confidenceScore: situation.confidence.score,
      window: situation.window,
      role: isPrimary ? "PRIMARY" : "CONTEXTUAL",
      evidenceFamilies: Array.from(new Set(situation.evidence.map((item) => item.family))).sort(),
      conflictCount: situation.conflicts.length,
      observedAt: situation.observedAt,
      effectiveAt: situation.effectiveAt,
      isSimulated: situation.isSimulated,
      provenance: situation.provenance,
      supportStatus,
      reasonCode,
    });
  }

  refs.sort((a, b) => {
    const statusDelta =
      SUPPORT_STATUS_ORDER[a.supportStatus] - SUPPORT_STATUS_ORDER[b.supportStatus];
    if (statusDelta !== 0) return statusDelta;
    if (a.role !== b.role) return a.role === "PRIMARY" ? -1 : 1;
    return a.refId.localeCompare(b.refId);
  });

  return refs.slice(0, MAX_EVIDENCE_REFS_PER_SIGNAL);
}

/**
 * Market Intelligence V2 Phase 3K — resolves this signal's own cause
 * snapshot from the SAME run's already-computed `causeAttributions`,
 * keyed off its PRIMARY evidence ref's `refId` (the `FusedSituation.id`
 * this signal is actually anchored to) — never a CONTEXTUAL ref, and never
 * a second cause computation. `null` when this signal has no PRIMARY ref
 * (structurally shouldn't happen — every asset candidate anchors at least
 * one situation) or Cause Attribution produced nothing for that situation.
 */
export function attachCause(
  evidence: SignalEvidenceRef[],
  causeAttributions: CauseAttributionResult[],
): CauseSnapshot | null {
  const primary = evidence.find((ref) => ref.role === "PRIMARY");
  if (!primary) return null;
  const result = findCauseAttributionForSituation(causeAttributions, primary.refId);
  return result ? toCauseSnapshot(result) : null;
}
