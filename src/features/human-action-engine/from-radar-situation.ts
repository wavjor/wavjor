import { collectEvidence } from "@/features/evidence-engine/collector";
import { computeThesisHealth } from "@/features/evidence-engine/thesis-health";
import type { ThesisHealthComparisonInput } from "@/features/evidence-engine/health-types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import { buildHumanActionDecision } from "@/features/human-action-engine/builder";
import type {
  HumanActionDecision,
  HumanActionDecisionSnapshot,
  HumanActionInput,
  HumanActionPersonalContext,
  HumanActionThesisContext,
  PositionContext,
} from "@/features/human-action-engine/types";

/**
 * Action-First UX V1 — bridges an already-computed `RadarSituationRecord`
 * (which already carries `.cause`, `.thesis`, `.personalRelevance`,
 * `.decisionGuidance` — see the Phase 1 audit) into a `HumanActionInput`,
 * builds the real `EvidenceBundle`/`ThesisHealth` (Evidence Engine V2.1/
 * V2.2, still SHADOW as far as the Radar/Thesis Lifecycle pipeline itself
 * is concerned — nothing here writes back to `record`), and returns the
 * final `HumanActionDecision`. Zero I/O: every input is data the caller
 * already has (Phase 6/40/41) — this function performs no fetch of its own.
 *
 * `record.thesis`/`record.decisionGuidance` are optional on
 * `RadarSituationRecord` (older rows may lack them) — this adapter
 * degrades to honest, conservative fallbacks rather than throwing, so a
 * presentation caller never needs its own null-handling branch (Phase 38).
 *
 * Position Protection & Decision Tracking V1 — `previousThesisHealth` closes
 * the gap Action-First UX V1 shipped with documented as a REMAINING_GAP:
 * callers with a real persisted `DecisionSnapshot`
 * (`decision-tracking/snapshot-builder.ts`'s `toThesisHealthComparisonInput`)
 * now thread it through to `computeThesisHealth`, so `trend`/`materiality`/
 * hysteresis become real instead of always `STABLE`/`null`. Optional and
 * defaults to `null` (today's exact behavior) — no existing caller/test
 * needs to change.
 */

const FALLBACK_SETUP_QUALITY = { score: 0, band: "IGNORE" as const, hardGateApplied: true, reasonCodes: ["human-action:no-decision-guidance-on-record"] };

/**
 * Exported (Part 5 §5/§9 follow-up) so a presentation layer can get real
 * `health`/`newsEvidence` to classify a news item's thesis relation against
 * WITHOUT running the full `buildHumanActionDecision()` policy engine —
 * this is the exact zero-I/O sub-computation that engine already does
 * internally; exposing it directly avoids computing (and discarding) a
 * full decision just to reach its `thesisContext`.
 */
export function buildThesisContext(
  record: RadarSituationRecord,
  now: string,
  previousThesisHealth: ThesisHealthComparisonInput | null = null,
): HumanActionThesisContext {
  const bundle = collectEvidence({
    assetSymbol: record.primarySymbol,
    now,
    causeSnapshot: record.cause,
    causeObservedAt: record.lastObservedAt,
    personalRelevance: record.personalRelevance ?? null,
  });
  const horizon = record.thesis?.horizon ?? "UNKNOWN";
  const health = computeThesisHealth(bundle, horizon, previousThesisHealth);

  return {
    health,
    thesisLifecycleState: record.thesis?.state ?? null,
    causeClassification: record.cause?.classification ?? null,
    setupQuality: record.decisionGuidance?.setupQuality ?? FALLBACK_SETUP_QUALITY,
    technicalActionConfidenceBand: record.decisionGuidance?.actionConfidence.band ?? "LOW",
    newsEvidence: bundle.items.filter((item) => item.family === "NEWS_CATALYST"),
  };
}

export type RadarSituationPersonalContext = {
  decisionProfile: DecisionUserProfile | null;
  hasDeployableCapital: boolean | null;
  deployableCapitalContext?: DeployableCapitalContext | null;
  assetExcluded: boolean;
};

export function buildHumanActionInputFromRadarSituation(params: {
  record: RadarSituationRecord;
  now: string;
  personal: RadarSituationPersonalContext;
  position: PositionContext | null;
  previous?: HumanActionDecisionSnapshot | null;
  previousThesisHealth?: ThesisHealthComparisonInput | null;
}): HumanActionInput {
  const { record } = params;
  const personalContext: HumanActionPersonalContext = {
    personalRelevance: record.personalRelevance ?? null,
    decisionProfile: params.personal.decisionProfile,
    hasDeployableCapital: params.personal.hasDeployableCapital,
    deployableCapitalContext: params.personal.deployableCapitalContext ?? null,
    assetExcluded: params.personal.assetExcluded,
  };

  return {
    assetSymbol: record.primarySymbol ?? record.radarSituationId,
    now: params.now,
    isHeld: record.personalRelevance?.isHeld ?? false,
    thesisContext: buildThesisContext(record, params.now, params.previousThesisHealth ?? null),
    personalContext,
    position: params.position,
    technicalGuidance: record.decisionGuidance?.action ?? "NO_ACTION",
    previous: params.previous ?? null,
  };
}

export function buildHumanActionDecisionFromRadarSituation(params: {
  record: RadarSituationRecord;
  now: string;
  personal: RadarSituationPersonalContext;
  position: PositionContext | null;
  previous?: HumanActionDecisionSnapshot | null;
  previousThesisHealth?: ThesisHealthComparisonInput | null;
}): HumanActionDecision {
  return buildHumanActionDecision(buildHumanActionInputFromRadarSituation(params));
}
