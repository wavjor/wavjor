import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type {
  DecisionGuidanceTruthInput,
  SetupQualityAssessment,
  SetupQualityBand,
} from "@/features/decision-guidance/types";

/**
 * Market Intelligence V2 Phase 6 — Setup Quality. "How good is the market
 * setup?", ZERO personal input. Deliberately a NEW, separate score from
 * Thesis Lifecycle's `confirmation-gate.ts` (that module's own doc comment
 * reserves this: "Phase 6's full 0-100 Setup Quality system"), not a
 * replacement — `confirmation-gate.ts` keeps deciding `thesis.state`
 * unmodified; this module only READS the resulting `thesis` snapshot as one
 * of several inputs, alongside signal strength, evidence diversity,
 * freshness, and thesis stability that `confirmation-gate.ts` doesn't
 * consider at all.
 *
 * Same "base + a handful of bonuses/penalties, clamped" shape as every
 * other scoring model in this app.
 */

const THESIS_STATE_POINTS: Record<string, number> = {
  EARLY_SETUP: 20,
  CONFIRMING: 35,
  CONFIRMED: 50,
  WEAKENING: 15,
  INVALIDATED: 0,
  RESOLVED: 0,
};

const SIGNAL_STRENGTH_WEIGHT = 0.2; // signalLink.strengthScore (0-100) -> up to 20 points
const FAMILY_DIVERSITY_POINTS_PER_FAMILY = 5;
const MAX_FAMILY_DIVERSITY_POINTS = 15; // up to 3 distinct live evidence families
const FRESHNESS_POINTS: Record<string, number> = { FRESH: 15, AGING: 5, STALE: 0, UNKNOWN: 0 };
// Max reachable: 50 (thesis) + 20 (signal) + 15 (evidence diversity) + 15 (freshness) = 100.

const CONTRADICTION_PENALTY_PER_ITEM = 8;
const MAX_CONTRADICTION_PENALTY = 20;
/** A thesis that has needed several material updates recently reads as less stable, even at an otherwise-high score. */
const INSTABILITY_PENALTY_PER_UPDATE = 3;
const MAX_INSTABILITY_PENALTY = 12;

function thesisStateContribution(state: string | undefined): number {
  if (!state) return 0;
  return THESIS_STATE_POINTS[state] ?? 0;
}

function signalStrengthContribution(input: DecisionGuidanceTruthInput): number {
  const link = input.signalLink;
  if (!link || link.isSimulated || !isEvidentiaryProvenance(link.provenance)) return 0;
  return Math.round(link.strengthScore * SIGNAL_STRENGTH_WEIGHT);
}

function evidenceDiversityContribution(input: DecisionGuidanceTruthInput): number {
  return Math.min(
    MAX_FAMILY_DIVERSITY_POINTS,
    input.evidenceQuality.familyCount * FAMILY_DIVERSITY_POINTS_PER_FAMILY,
  );
}

function freshnessContribution(input: DecisionGuidanceTruthInput): number {
  return FRESHNESS_POINTS[input.freshness] ?? 0;
}

function contradictionPenalty(input: DecisionGuidanceTruthInput): number {
  const count = input.cause?.contradictingEvidence.length ?? 0;
  return Math.min(MAX_CONTRADICTION_PENALTY, count * CONTRADICTION_PENALTY_PER_ITEM);
}

function instabilityPenalty(input: DecisionGuidanceTruthInput): number {
  const count = input.thesis?.materialUpdates.length ?? 0;
  return Math.min(MAX_INSTABILITY_PENALTY, count * INSTABILITY_PENALTY_PER_UPDATE);
}

/**
 * Fails closed to `IGNORE` — mirrors `thesis-lifecycle/confirmation-gate.ts`'s
 * `meetsEarlySetupGate` conditions (simulated/non-evidentiary evidence,
 * unknown direction, stale/unknown freshness can never present as a
 * trustworthy setup), plus a genuinely INVALIDATED thesis, which can never
 * be a "good setup" no matter how strong its historical evidence was.
 */
function hardGateFails(input: DecisionGuidanceTruthInput): boolean {
  if (input.isSimulated) return true;
  if (!isEvidentiaryProvenance(input.provenance)) return true;
  if (input.direction === "UNKNOWN") return true;
  if (input.freshness === "STALE" || input.freshness === "UNKNOWN") return true;
  if (input.thesis?.state === "INVALIDATED") return true;
  return false;
}

const WATCHING_CEILING = 25;
const EARLY_SETUP_CEILING = 50;
const HIGH_QUALITY_CEILING = 75;

function bandForScore(score: number): SetupQualityBand {
  if (score < WATCHING_CEILING) return "WATCHING";
  if (score < EARLY_SETUP_CEILING) return "EARLY_SETUP";
  if (score < HIGH_QUALITY_CEILING) return "HIGH_QUALITY";
  return "EXCEPTIONAL";
}

export function computeSetupQuality(input: DecisionGuidanceTruthInput): SetupQualityAssessment {
  const reasonCodes: string[] = [];

  if (hardGateFails(input)) {
    reasonCodes.push("setup-quality:hard-gate-failed");
    return { score: 0, band: "IGNORE", hardGateApplied: true, reasonCodes };
  }

  let score = 0;

  const thesisPoints = thesisStateContribution(input.thesis?.state);
  if (thesisPoints > 0) {
    score += thesisPoints;
    reasonCodes.push(`setup-quality:thesis-contribution=${thesisPoints}`);
  }

  const signalPoints = signalStrengthContribution(input);
  if (signalPoints > 0) {
    score += signalPoints;
    reasonCodes.push(`setup-quality:signal-contribution=${signalPoints}`);
  }

  const diversityPoints = evidenceDiversityContribution(input);
  if (diversityPoints > 0) {
    score += diversityPoints;
    reasonCodes.push(`setup-quality:evidence-diversity-contribution=${diversityPoints}`);
  }

  const freshnessPoints = freshnessContribution(input);
  if (freshnessPoints > 0) {
    score += freshnessPoints;
    reasonCodes.push(`setup-quality:freshness-contribution=${freshnessPoints}`);
  }

  const contradiction = contradictionPenalty(input);
  if (contradiction > 0) {
    score -= contradiction;
    reasonCodes.push(`setup-quality:contradiction-penalty=${contradiction}`);
  }

  const instability = instabilityPenalty(input);
  if (instability > 0) {
    score -= instability;
    reasonCodes.push(`setup-quality:instability-penalty=${instability}`);
  }

  const clamped = Math.min(100, Math.max(0, score));
  return { score: clamped, band: bandForScore(clamped), hardGateApplied: false, reasonCodes };
}
