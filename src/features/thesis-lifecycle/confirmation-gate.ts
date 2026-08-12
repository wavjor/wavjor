import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type {
  RadarEvidenceQuality,
  RadarFreshnessState,
  RadarSeverity,
} from "@/features/radar-engine/types";
import type { CauseSnapshot } from "@/features/cause-attribution/types";

/**
 * Phase 4S — an EXPLICITLY INTERIM confirmation gate, deliberately isolated
 * in its own small module so Phase 6's full 0-100 Setup Quality system can
 * later replace or extend it WITHOUT touching `interpreter.ts`'s state
 * machine at all (the interpreter only ever calls `computeConfirmationScore`/
 * `meetsEarlySetupGate` by name — swap the implementation, keep the
 * contract). Every threshold here is a single, named, documented export —
 * never a magic number scattered through lifecycle logic.
 *
 * Small and explainable by design (same "base + a handful of bonuses/
 * penalties, clamped" shape as `intelligence-fusion/scoring.ts`'s
 * `computeFusionConfidence`/`cause-attribution/confidence.ts`'s
 * `computeCauseConfidence` — this codebase's established pattern for this
 * kind of score, never dozens of micro-weights).
 */

/** Below this, a situation is honest noise — never surfaced as a thesis at all (Phase 4D: "a random +0.3% move alone should not" become EARLY_SETUP). */
export const MINIMUM_EARLY_SETUP_SCORE = 25;

/** At or above this, a thesis has crossed the confirmation standard (Phase 4F). Deliberately reachable by severity+evidence-quality ALONE (max 35+30=65) — a real confirmed thesis; PLUS a real catalyst can complete it — Phase 4F: "a catalyst should not be mandatory." */
export const CONFIRMATION_THRESHOLD_SCORE = 65;

const SEVERITY_WEIGHT = 0.35; // severity.score (0-100) -> up to 35 points
const MAX_FAMILY_CONTRIBUTION = 24; // up to 3 distinct live evidence families @ 8 each
const FAMILY_POINTS_PER_FAMILY = 8;
const MAX_SUPPORT_CONTRIBUTION = 6; // up to 3 live supporting refs @ 2 each
const SUPPORT_POINTS_PER_REF = 2;
// MAX_FAMILY_CONTRIBUTION + MAX_SUPPORT_CONTRIBUTION = 30 max market-evidence points.

const CAUSE_CLASSIFICATION_BONUS: Record<CauseSnapshot["classification"], number> = {
  CONFIRMED_CATALYST: 25,
  LIKELY_DRIVER: 18,
  CONTRIBUTING_FACTORS: 10,
  CAUSE_UNKNOWN: 0,
};
const CAUSE_CONFIDENCE_WEIGHT = 0.1; // cause.confidenceScore (0-100) -> up to 9.5 points
const MAX_CAUSE_CONTRIBUTION = 35;

const CONTRADICTION_PENALTY_PER_ITEM = 10;
const MAX_CONTRADICTION_PENALTY = 20;

export type ConfirmationScoreInput = {
  severity: RadarSeverity;
  evidenceQuality: RadarEvidenceQuality;
  cause: CauseSnapshot | null;
};

/** Severity is Radar's own already-computed objective-size score — reused verbatim, never recomputed. */
function severityContribution(severity: RadarSeverity): number {
  return Math.round(severity.score * SEVERITY_WEIGHT);
}

/** Family diversity + supporting-ref count — same "diversity over volume" discipline every scoring model in this app already applies. */
function marketEvidenceContribution(quality: RadarEvidenceQuality): number {
  const familyPart = Math.min(
    MAX_FAMILY_CONTRIBUTION,
    quality.familyCount * FAMILY_POINTS_PER_FAMILY,
  );
  const supportPart = Math.min(
    MAX_SUPPORT_CONTRIBUTION,
    quality.liveSupportingCount * SUPPORT_POINTS_PER_REF,
  );
  return familyPart + supportPart;
}

/** A real catalyst STRENGTHENS confirmation but is never required (Phase 4F) — `cause: null`/`CAUSE_UNKNOWN` contributes exactly 0, never a negative. */
function causeContribution(cause: CauseSnapshot | null): number {
  if (!cause) return 0;
  const classificationBonus = CAUSE_CLASSIFICATION_BONUS[cause.classification];
  const confidencePart = Math.round(cause.confidenceScore * CAUSE_CONFIDENCE_WEIGHT);
  return Math.min(MAX_CAUSE_CONTRIBUTION, classificationBonus + confidencePart);
}

function contradictionPenalty(cause: CauseSnapshot | null): number {
  const count = cause?.contradictingEvidence.length ?? 0;
  return Math.min(MAX_CONTRADICTION_PENALTY, count * CONTRADICTION_PENALTY_PER_ITEM);
}

export type ConfirmationScoreResult = { score: number; reasons: string[] };

export function computeConfirmationScore(input: ConfirmationScoreInput): ConfirmationScoreResult {
  const reasons: string[] = [];
  let score = 0;

  const severityPoints = severityContribution(input.severity);
  if (severityPoints > 0) {
    score += severityPoints;
    reasons.push(`thesis:severity-contribution=${severityPoints}`);
  }

  const evidencePoints = marketEvidenceContribution(input.evidenceQuality);
  if (evidencePoints > 0) {
    score += evidencePoints;
    reasons.push(`thesis:evidence-contribution=${evidencePoints}`);
  }

  const causePoints = causeContribution(input.cause);
  if (causePoints > 0) {
    score += causePoints;
    reasons.push(`thesis:cause-contribution=${causePoints}`);
  }

  const penalty = contradictionPenalty(input.cause);
  if (penalty > 0) {
    score -= penalty;
    reasons.push(`thesis:contradiction-penalty=${penalty}`);
  }

  return { score: Math.min(100, Math.max(0, score)), reasons };
}

export type EarlySetupGateInput = {
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
  direction: FinancialEventDirection;
  freshness: RadarFreshnessState;
  cause: CauseSnapshot | null;
};

/**
 * Phase 4D — the minimum bar. ALL of: real (non-simulated, evidentiary)
 * evidence, at least one real market-direction primitive (never `UNKNOWN`
 * direction), acceptable freshness (`FRESH`/`AGING`, never `STALE`/
 * `UNKNOWN`), no fatal (`CONTRADICTORY`) direction fit from Cause
 * Attribution, and the confirmation score above `MINIMUM_EARLY_SETUP_SCORE`.
 * Every condition fails closed — "no" is the honest default whenever a
 * required signal is missing.
 */
export function meetsEarlySetupGate(input: EarlySetupGateInput, score: number): boolean {
  if (input.isSimulated) return false;
  if (!isEvidentiaryProvenance(input.provenance)) return false;
  if (input.direction === "UNKNOWN") return false;
  if (input.freshness === "STALE" || input.freshness === "UNKNOWN") return false;
  if (input.cause?.directionFit === "CONTRADICTORY") return false;
  return score >= MINIMUM_EARLY_SETUP_SCORE;
}

export function meetsConfirmationThreshold(score: number): boolean {
  return score >= CONFIRMATION_THRESHOLD_SCORE;
}
