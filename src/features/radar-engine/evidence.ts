import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { FusedSituation } from "@/features/intelligence-fusion/types";
import type { WavjorSignal } from "@/features/signal-engine/types";
import { ageInHours, EVIDENCE_STALE_AFTER_HOURS } from "@/features/radar-engine/freshness";
import type {
  RadarEvidenceQuality,
  RadarEvidenceRef,
  RadarEvidenceSupportStatus,
  RadarSignalLink,
} from "@/features/radar-engine/types";

/**
 * Evidence extraction — maps the identity group's already-built
 * `FusedSituation`s (and, at lifecycle time, a material Signal change) onto
 * bounded `RadarEvidenceRef`s. Nothing is recomputed: direction,
 * importance, confidence, provenance and timestamps are copied VERBATIM —
 * the same never-upgrade discipline as the Signal Engine's evidence layer.
 */

export const MAX_EVIDENCE_REFS_PER_SITUATION = 12;

function classifySupport(
  situation: FusedSituation,
  evaluatedAt: string,
): { supportStatus: RadarEvidenceSupportStatus; reasonCode: string } {
  if (!isEvidentiaryProvenance(situation.provenance) || situation.isSimulated) {
    return {
      supportStatus: "EXCLUDED_PROVENANCE",
      reasonCode: "excluded:non-evidentiary-provenance",
    };
  }
  const age = ageInHours(situation.observedAt, evaluatedAt);
  if (age === null) {
    return { supportStatus: "EXCLUDED_STALE", reasonCode: "excluded:unparseable-observed-at" };
  }
  if (age > EVIDENCE_STALE_AFTER_HOURS) {
    return { supportStatus: "EXCLUDED_STALE", reasonCode: "excluded:stale-evidence" };
  }
  if (situation.direction === "UNKNOWN") {
    return { supportStatus: "CONTEXT", reasonCode: "context:no-directional-read" };
  }
  return { supportStatus: "SUPPORTING", reasonCode: "supporting:live-fresh-directional" };
}

const SUPPORT_STATUS_ORDER: Record<RadarEvidenceSupportStatus, number> = {
  SUPPORTING: 0,
  CONTEXT: 1,
  EXCLUDED_STALE: 2,
  EXCLUDED_PROVENANCE: 3,
};

/** Evidence refs for one identity group — deterministically ordered (supporting first, then refId) and capped, keeping supporting evidence preferentially. */
export function buildRadarEvidence(
  situations: FusedSituation[],
  evaluatedAt: string,
): RadarEvidenceRef[] {
  const refs: RadarEvidenceRef[] = situations.map((situation) => {
    const { supportStatus, reasonCode } = classifySupport(situation, evaluatedAt);
    return {
      refId: situation.id,
      kind: "fused-situation" as const,
      situationType: situation.situationType,
      subjectKey: situation.subjectKey,
      direction: situation.direction,
      importanceBand: situation.importance.band,
      confidenceScore: situation.confidence.score,
      window: situation.window,
      evidenceFamilies: Array.from(new Set(situation.evidence.map((item) => item.family))).sort(),
      observedAt: situation.observedAt,
      effectiveAt: situation.effectiveAt,
      isSimulated: situation.isSimulated,
      provenance: situation.provenance,
      supportStatus,
      reasonCode,
    };
  });

  refs.sort((a, b) => {
    const statusDelta =
      SUPPORT_STATUS_ORDER[a.supportStatus] - SUPPORT_STATUS_ORDER[b.supportStatus];
    if (statusDelta !== 0) return statusDelta;
    return a.refId.localeCompare(b.refId);
  });

  return refs.slice(0, MAX_EVIDENCE_REFS_PER_SITUATION);
}

export function computeEvidenceQuality(refs: RadarEvidenceRef[]): RadarEvidenceQuality {
  const supporting = refs.filter(
    (ref) =>
      ref.supportStatus === "SUPPORTING" &&
      isEvidentiaryProvenance(ref.provenance) &&
      !ref.isSimulated,
  );
  const families = new Set<string>();
  let maxConfidence = 0;
  for (const ref of supporting) {
    for (const family of ref.evidenceFamilies) families.add(family);
    maxConfidence = Math.max(maxConfidence, ref.confidenceScore);
  }
  return {
    liveSupportingCount: supporting.length,
    familyCount: families.size,
    maxConfidenceScore: maxConfidence,
  };
}

/** The read-only Signal snapshot for a primary asset — linkage only, never recomputation. `null` when no signal exists for the symbol. */
export function buildSignalLink(
  primarySymbol: string | null,
  wavjorSignals: WavjorSignal[],
): RadarSignalLink | null {
  if (!primarySymbol) return null;
  const signal = wavjorSignals.find((entry) => entry.symbol === primarySymbol);
  if (!signal) return null;
  return {
    signalId: signal.signalId,
    lifecycle: signal.lifecycle,
    direction: signal.direction,
    strengthBand: signal.strength.band,
    strengthScore: signal.strength.score,
    actionDirection: signal.actionDirection,
    updatedAt: signal.updatedAt,
    provenance: signal.provenance,
    isSimulated: signal.isSimulated,
  };
}

const SIGNAL_BAND_TO_IMPORTANCE: Record<
  RadarSignalLink["strengthBand"],
  RadarEvidenceRef["importanceBand"]
> = {
  STRONG: "HIGH",
  MODERATE: "MEDIUM",
  WEAK: "LOW",
  NONE: "LOW",
};

/**
 * A MATERIAL Signal change (lifecycle, direction, or strength band — never
 * a small score wobble, see `lifecycle.ts`) represented as CONTEXT
 * evidence: it enriches and explains the situation without voting on its
 * truth, keeping Radar and Signal uncollapsed. The Signal's own provenance/
 * trust state rides along verbatim.
 */
export function buildSignalChangeEvidence(
  link: RadarSignalLink,
  changeCode: string,
): RadarEvidenceRef {
  return {
    refId: link.signalId,
    kind: "signal-change",
    situationType: null,
    subjectKey: link.signalId,
    direction:
      link.direction === "POSITIVE"
        ? "POSITIVE"
        : link.direction === "NEGATIVE"
          ? "NEGATIVE"
          : "UNKNOWN",
    importanceBand: SIGNAL_BAND_TO_IMPORTANCE[link.strengthBand],
    confidenceScore: link.strengthScore,
    window: null,
    evidenceFamilies: ["signal"],
    observedAt: link.updatedAt,
    effectiveAt: link.updatedAt,
    isSimulated: link.isSimulated,
    provenance: link.provenance,
    supportStatus: "CONTEXT",
    reasonCode: `context:signal-change:${changeCode}`,
  };
}
