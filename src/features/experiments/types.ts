import type { ExperimentStatus, ExperimentVariantKind } from "@/types/database.types";
import type { DirectionOutcome } from "@/features/outcome-evaluation/types";

export type { ExperimentStatus, ExperimentVariantKind };

/**
 * Research Experiment Framework V1 (Pre-Phase-31 completion pass) —
 * CONTROL vs CANDIDATE, observational-first. Nothing in this module is
 * wired into any live decision-guidance code path: assignment is a
 * standalone, offline/research-only utility nothing in production calls
 * yet (same "built, real, not yet consumed" shape Phase 21-23's Decision/
 * Outcome Memory started in before their own visibility phase), and a
 * CANDIDATE can only ever reach real users through the pre-existing
 * feature-flag mechanism (Phase 18), gated explicitly per experiment,
 * never by default.
 */
export type Experiment = {
  id: string;
  name: string;
  hypothesis: string;
  status: ExperimentStatus;
  ownerNote: string | null;
  createdBy: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
};

export type ExperimentVariant = {
  id: string;
  experimentId: string;
  kind: ExperimentVariantKind;
  label: string;
  description: string | null;
  /** Immutable once created — see service.ts's own doc comment. */
  configSnapshot: Record<string, unknown>;
  configHash: string;
  createdAt: string;
};

export type ExperimentAssignment = {
  id: string;
  experimentId: string;
  variantId: string;
  subjectKey: string;
  assignedAt: string;
};

/** `outcomeRef` reuses the existing `DirectionOutcome` vocabulary (`outcome-evaluation/types.ts`) — never a second, competing outcome model. */
export type ExperimentObservation = {
  id: string;
  experimentId: string;
  variantId: string;
  subjectKey: string;
  decisionRef: Record<string, unknown>;
  outcomeRef: { directionOutcome: DirectionOutcome } | null;
  observedAt: string;
};

export type ExperimentVariantResult = {
  variantId: string;
  label: string;
  kind: ExperimentVariantKind;
  sampleCount: number;
  resolvedCount: number;
  unresolvedCount: number;
  winCount: number;
  lossCount: number;
  neutralCount: number;
  hitRatePercent: number | null;
  /** `true` when `resolvedCount` is below `MIN_SAMPLE_SIZE_FOR_RESULT` — the caller must not present `hitRatePercent` as meaningful when this is true. */
  belowMinimumSampleSize: boolean;
};

export type ExperimentResult = {
  experimentId: string;
  generatedAt: string;
  variants: ExperimentVariantResult[];
};
