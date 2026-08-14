import type { RiskProfile } from "@/features/personal-relevance/types";
import type {
  BehavioralRiskReaction,
  PortfolioDeclineToleranceBand,
  ProfileConfidence,
} from "@/features/investment-profile/types";

/**
 * Phase 4/25/26 — deterministic risk derivation. Never trusts a self-picked
 * label alone: combines it with two behavioral signals (reaction to a 10%
 * decline, and the largest decline the user says they could tolerate) and,
 * on disagreement, always resolves to the SAFER (more conservative) of the
 * two — the same "safer interpretation on conflict" rule Phase 25 requires.
 * Pure and side-effect-free so it's trivially unit-testable; no LLM
 * involved anywhere in this file (Phase 36).
 */

const RISK_SCORE: Record<RiskProfile, 1 | 2 | 3> = {
  CONSERVATIVE: 1,
  BALANCED: 2,
  AGGRESSIVE: 3,
};

const SCORE_TO_RISK: Record<1 | 2 | 3, RiskProfile> = {
  1: "CONSERVATIVE",
  2: "BALANCED",
  3: "AGGRESSIVE",
};

const REACTION_SCORE: Record<BehavioralRiskReaction, 1 | 2 | 3> = {
  REDUCE_QUICKLY: 1,
  WAIT: 2,
  ADD_ON_WEAKNESS: 3,
};

const DECLINE_TOLERANCE_SCORE: Record<PortfolioDeclineToleranceBand, 1 | 2 | 3> = {
  UNDER_5: 1,
  "5_TO_10": 1,
  "10_TO_20": 2,
  "20_TO_30": 3,
  OVER_30: 3,
};

export type RiskDerivationInput = {
  statedRiskLabel: RiskProfile | null;
  behavioralRiskReaction: BehavioralRiskReaction | null;
  portfolioDeclineTolerance: PortfolioDeclineToleranceBand | null;
};

export type RiskDerivationResult = {
  /** Always resolvable — falls back to the existing `BALANCED` default when no signal exists at all. */
  effectiveRiskProfile: RiskProfile;
  riskProfileConflict: boolean;
  /**
   * Personalization V3 (9.3) — WHY, in plain language, when
   * `riskProfileConflict` is `true`; `null` whenever there's no conflict to
   * explain. Never hides a detected conflict behind a bare boolean.
   */
  conflictReason: string | null;
  /** Confidence in `effectiveRiskProfile` specifically — folded into the wider profile confidence by `completeness.ts`. */
  confidence: ProfileConfidence;
};

const RISK_LABEL_TEXT: Record<RiskProfile, string> = {
  CONSERVATIVE: "conservative",
  BALANCED: "balanced",
  AGGRESSIVE: "aggressive",
};

const DEFAULT_RISK_PROFILE: RiskProfile = "BALANCED";

function round(score: number): 1 | 2 | 3 {
  const rounded = Math.round(score);
  if (rounded <= 1) return 1;
  if (rounded >= 3) return 3;
  return 2;
}

/**
 * `behavioralScore` averages whichever of the two behavioral signals are
 * present (either alone is a valid, if weaker, signal). A "conflict" is
 * only ever declared between a STATED label and a real behavioral score —
 * the two behavioral inputs disagreeing with each other isn't modeled as a
 * conflict (there's no "the user's own label" to protect them from in that
 * case), it just averages into a slightly less confident single score.
 */
export function deriveEffectiveRiskProfile(input: RiskDerivationInput): RiskDerivationResult {
  const { statedRiskLabel, behavioralRiskReaction, portfolioDeclineTolerance } = input;

  const behavioralScores: number[] = [];
  if (behavioralRiskReaction) behavioralScores.push(REACTION_SCORE[behavioralRiskReaction]);
  if (portfolioDeclineTolerance) behavioralScores.push(DECLINE_TOLERANCE_SCORE[portfolioDeclineTolerance]);
  const behavioralScore =
    behavioralScores.length > 0
      ? behavioralScores.reduce((sum, score) => sum + score, 0) / behavioralScores.length
      : null;

  const statedScore = statedRiskLabel ? RISK_SCORE[statedRiskLabel] : null;

  if (statedScore !== null && behavioralScore !== null) {
    const behavioralRounded = round(behavioralScore);
    const conflict = Math.abs(statedScore - behavioralRounded) >= 1 && statedScore !== behavioralRounded;
    if (conflict) {
      // Safer interpretation always wins — the lower (more conservative) of the two.
      const saferScore = Math.min(statedScore, behavioralRounded) as 1 | 2 | 3;
      return {
        effectiveRiskProfile: SCORE_TO_RISK[saferScore],
        riskProfileConflict: true,
        conflictReason: `You said ${RISK_LABEL_TEXT[statedRiskLabel!]}, but your other answers imply a more ${RISK_LABEL_TEXT[SCORE_TO_RISK[saferScore]]} tolerance — Wavjor used the safer interpretation.`,
        confidence: "LOW",
      };
    }
    return {
      effectiveRiskProfile: SCORE_TO_RISK[statedScore],
      riskProfileConflict: false,
      conflictReason: null,
      confidence: "HIGH",
    };
  }

  if (statedScore !== null) {
    return {
      effectiveRiskProfile: SCORE_TO_RISK[statedScore],
      riskProfileConflict: false,
      conflictReason: null,
      confidence: "MEDIUM",
    };
  }

  if (behavioralScore !== null) {
    return {
      effectiveRiskProfile: SCORE_TO_RISK[round(behavioralScore)],
      riskProfileConflict: false,
      conflictReason: null,
      confidence: "MEDIUM",
    };
  }

  return {
    effectiveRiskProfile: DEFAULT_RISK_PROFILE,
    riskProfileConflict: false,
    conflictReason: null,
    confidence: "LOW",
  };
}
