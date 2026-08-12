import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type {
  RadarEvidenceQuality,
  RadarFreshnessState,
  RadarLifecycleState,
  RadarSeverity,
  RadarSignalLink,
} from "@/features/radar-engine/types";
import type { CauseSnapshot } from "@/features/cause-attribution/types";
import {
  computeConfirmationScore,
  meetsConfirmationThreshold,
  meetsEarlySetupGate,
} from "@/features/thesis-lifecycle/confirmation-gate";
import type {
  ThesisMaterialUpdate,
  ThesisSnapshot,
  ThesisState,
} from "@/features/thesis-lifecycle/types";

/**
 * Phase 4 — the deterministic thesis-state interpreter. NEVER a second
 * transition engine: Radar's own `lifecycle.ts` remains the sole
 * authoritative mechanism for WHETHER this situation materially changed
 * this run (`newRadarLifecycle`, already computed by `applyRadarLifecycle()`
 * before this function is ever called) — this function only INTERPRETS
 * that already-decided transition, plus the situation's own already-
 * computed severity/evidence/cause, into the richer thesis vocabulary.
 *
 * Current-to-target mapping (Phase 4A), traced from `radar-engine/lifecycle.ts`'s
 * real transition semantics, not assumed by name:
 * - Radar `NEW` (first sighting OR a genuine reopen) -> thesis `EARLY_SETUP`
 *   if the minimum bar is met, else no thesis at all (Radar creates a
 *   record for any live-evidence situation; the thesis layer is stricter).
 * - Radar `ACTIVE` ("stabilized," or a relevance/urgency/signal change with
 *   no severity delta) -> thesis stays whatever the confirmation score says
 *   right now (`EARLY_SETUP` or `CONFIRMED`) — Radar's own ACTIVE state
 *   doesn't distinguish these; only the score does.
 * - Radar `STRENGTHENING` (material severity increase) -> thesis
 *   `CONFIRMING` (evidence genuinely increasing) unless the score ALREADY
 *   crosses the confirmation threshold, in which case straight to
 *   `CONFIRMED` — a strong enough single jump can confirm directly,
 *   matching Phase 4T Scenario 1's "with strong enough continued evidence:
 *   CONFIRMED."
 * - Radar `WEAKENING` (material severity decrease) -> thesis `WEAKENING`,
 *   but ONLY when a real prior active thesis existed (Phase 4G: "There
 *   must be a prior active thesis state") — a situation that never even
 *   reached `EARLY_SETUP` can never be reported as "weakening."
 * - Radar `INVALIDATED` (direction reversal via the missing-situation
 *   contradiction path, or Radar's own explicit contradiction detection)
 *   -> thesis `INVALIDATED`, unconditionally — the strongest possible read,
 *   evaluated first, before anything else.
 * - Radar `RESOLVED` is currently NEVER assigned by the frozen engine
 *   itself (see `radar-engine/lifecycle.ts`'s own module doc comment: "no
 *   automatic RESOLVED path exists in V1... dormant... for a future phase
 *   with genuine completion evidence"). This phase supplies that genuine
 *   completion evidence WITHOUT touching Radar's own frozen transition
 *   code: the situation's linked Signal (frozen Signal Engine, read-only
 *   `signalLink`) reaching `CLOSED` (`insufficient-evidence` — its own
 *   story genuinely wound down) is treated as real completion evidence for
 *   the THESIS layer specifically. Radar's own `lifecycle` column is never
 *   set to `RESOLVED` by this phase — `thesis.state` is the only place
 *   `RESOLVED` is ever recorded.
 */

const RADAR_ACTIVE_FAMILY: ReadonlySet<RadarLifecycleState> = new Set([
  "NEW",
  "ACTIVE",
  "STRENGTHENING",
  "WEAKENING",
]);

const ACTIVE_THESIS_STATES: ReadonlySet<ThesisState> = new Set([
  "EARLY_SETUP",
  "CONFIRMING",
  "CONFIRMED",
]);
const TERMINAL_THESIS_STATES: ReadonlySet<ThesisState> = new Set(["INVALIDATED", "RESOLVED"]);

export type ThesisInterpretationAssessment = {
  severity: RadarSeverity;
  evidenceQuality: RadarEvidenceQuality;
  freshness: RadarFreshnessState;
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
  direction: FinancialEventDirection;
  signalLink: RadarSignalLink | null;
  cause: CauseSnapshot | null;
};

export type ThesisInterpretationInput = {
  /** The previously PERSISTED Radar record's own `lifecycle` — `null` when no previous record exists at all (this situation's first-ever evaluation). */
  previousRadarLifecycle: RadarLifecycleState | null;
  /** THIS run's already-computed Radar lifecycle (from `applyRadarLifecycle()`'s own output) — never recomputed here. */
  newRadarLifecycle: RadarLifecycleState;
  assessment: ThesisInterpretationAssessment;
  previousThesis: ThesisSnapshot | null;
};

export type ThesisInterpretationResult = {
  /** `null` means no thesis is surfaced this evaluation — honest noise suppression (Phase 4D), never a fabricated `EARLY_SETUP`. */
  state: ThesisState | null;
  reasonCodes: string[];
  confirmationScore: number;
};

export function interpretThesisState(input: ThesisInterpretationInput): ThesisInterpretationResult {
  const { score, reasons: scoreReasons } = computeConfirmationScore(input.assessment);

  // 1. Explicit invalidation always wins — evaluated before anything else,
  // exactly mirroring Radar's own "reversal first — the strongest possible
  // change" discipline (signal-engine/lifecycle.ts's own comment).
  if (input.newRadarLifecycle === "INVALIDATED") {
    return {
      state: "INVALIDATED",
      reasonCodes: ["thesis:invalidation-condition-met"],
      confirmationScore: score,
    };
  }

  // 2. Dormant-state handling — no silent reactivation (Phase 4U tests
  // #10/#11). A terminal thesis only ever reopens when RADAR ITSELF just
  // performed a genuine reopen (previous Radar lifecycle was dormant, this
  // run's Radar lifecycle is a fresh "NEW") — never from time passing or a
  // thesis-layer-only judgment.
  const previousWasTerminal = input.previousThesis
    ? TERMINAL_THESIS_STATES.has(input.previousThesis.state)
    : false;
  const radarJustReopened =
    input.previousRadarLifecycle !== null &&
    !RADAR_ACTIVE_FAMILY.has(input.previousRadarLifecycle) &&
    input.newRadarLifecycle === "NEW";

  if (previousWasTerminal && !radarJustReopened) {
    return {
      state: input.previousThesis!.state,
      reasonCodes: ["thesis:remains-dormant"],
      confirmationScore: score,
    };
  }

  const effectivePreviousThesis = radarJustReopened ? null : input.previousThesis;
  const reopenReason = radarJustReopened ? ["thesis:reopened"] : [];

  // 3. RESOLVED — genuine completion evidence from the linked (frozen)
  // Signal Engine, only when a real prior active thesis existed (never a
  // fresh situation resolving before it was ever established).
  if (
    input.assessment.signalLink?.lifecycle === "CLOSED" &&
    effectivePreviousThesis &&
    ACTIVE_THESIS_STATES.has(effectivePreviousThesis.state)
  ) {
    return {
      state: "RESOLVED",
      reasonCodes: [...reopenReason, "thesis:resolved-signal-closed"],
      confirmationScore: score,
    };
  }

  // 4. The minimum bar — honest noise suppression.
  const passesMinimum = meetsEarlySetupGate(input.assessment, score);
  if (!passesMinimum) {
    if (effectivePreviousThesis && ACTIVE_THESIS_STATES.has(effectivePreviousThesis.state)) {
      return {
        state: "WEAKENING",
        reasonCodes: [...reopenReason, ...scoreReasons, "thesis:evidence-no-longer-sufficient"],
        confirmationScore: score,
      };
    }
    return {
      state: null,
      reasonCodes: [
        ...reopenReason,
        ...scoreReasons,
        "thesis:insufficient-evidence-for-early-setup",
      ],
      confirmationScore: score,
    };
  }

  // 5. Confirmation.
  if (meetsConfirmationThreshold(score)) {
    return {
      state: "CONFIRMED",
      reasonCodes: [...reopenReason, ...scoreReasons, "thesis:confirmation-threshold-met"],
      confirmationScore: score,
    };
  }

  // 6. Weakening — only ever a DOWNGRADE from a real prior active thesis.
  if (
    input.newRadarLifecycle === "WEAKENING" &&
    effectivePreviousThesis &&
    ACTIVE_THESIS_STATES.has(effectivePreviousThesis.state)
  ) {
    return {
      state: "WEAKENING",
      reasonCodes: [...reopenReason, ...scoreReasons, "thesis:strength-decreased-materially"],
      confirmationScore: score,
    };
  }

  // 7. Confirming — evidence genuinely progressing, not yet confirmed.
  if (
    input.newRadarLifecycle === "STRENGTHENING" ||
    effectivePreviousThesis?.state === "CONFIRMING" ||
    effectivePreviousThesis?.state === "WEAKENING"
  ) {
    return {
      state: "CONFIRMING",
      reasonCodes: [...reopenReason, ...scoreReasons, "thesis:evidence-strengthening"],
      confirmationScore: score,
    };
  }

  // 8. Default active state: a real, minimum-bar-clearing setup that
  // isn't (yet) progressing or confirmed.
  return {
    state: "EARLY_SETUP",
    reasonCodes: [
      ...reopenReason,
      ...scoreReasons,
      effectivePreviousThesis ? "thesis:remains-early-setup" : "thesis:early-setup-created",
    ],
    confirmationScore: score,
  };
}

// ---------------------------------------------------------------------------
// Phase 4N — material update without a lifecycle/state transition
// ---------------------------------------------------------------------------

/** Bounded, same "cap, never unbounded growth" discipline as every evidence array in this app. */
export const MAX_THESIS_MATERIAL_UPDATES = 5;

/** A cause classification change, or a confidence swing of at least this many points, counts as material — small wobble within the same classification never does (Phase 4N: "optionally produce a history event if material"). */
export const CAUSE_CONFIDENCE_MATERIAL_DELTA = 15;

export function causeChangedMaterially(
  previous: CauseSnapshot | null,
  current: CauseSnapshot | null,
): boolean {
  if (!previous && !current) return false;
  if (!previous || !current) return true;
  if (previous.classification !== current.classification) return true;
  return (
    Math.abs(previous.confidenceScore - current.confidenceScore) >= CAUSE_CONFIDENCE_MATERIAL_DELTA
  );
}

/**
 * Appends a bounded material-update record and refreshes `cause`/
 * `confirmationScore` on an EXISTING thesis snapshot — deliberately never a
 * `state`/`sinceAt` change (that would make this a state transition, which
 * belongs to `interpretThesisState()` alone, never this function).
 */
export function appendMaterialUpdate(
  previous: ThesisSnapshot,
  occurredAt: string,
  newCause: CauseSnapshot | null,
  newConfirmationScore: number,
): ThesisSnapshot {
  const update: ThesisMaterialUpdate = {
    occurredAt,
    reasonCodes: ["thesis:cause-updated"],
    previousCauseClassification: previous.cause?.classification ?? null,
    newCauseClassification: newCause?.classification ?? null,
    previousConfirmationScore: previous.confirmationScore,
    newConfirmationScore,
  };
  return {
    ...previous,
    cause: newCause,
    confirmationScore: newConfirmationScore,
    materialUpdates: [...previous.materialUpdates, update].slice(-MAX_THESIS_MATERIAL_UPDATES),
  };
}
