import { MARKET_TRUTH_FAMILIES } from "@/features/evidence-engine/health-types";
import type {
  ContradictionSeverityLevel,
  EvidenceFamilyState,
  FamilyDominance,
} from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 28 — deterministic change reasons. Every
 * meaningful Thesis Health change gets a plain-language, template-based
 * (never LLM-generated) reason string built ONLY from real family-state
 * deltas — this is what will later let a UI say "confidence is weakening
 * because volume and relative strength no longer confirm the move" without
 * any model call.
 */

const FAMILY_LABEL: Record<string, string> = {
  PRICE_MOMENTUM: "price momentum",
  VOLUME_LIQUIDITY: "volume",
  VOLATILITY: "volatility",
  RELATIVE_STRENGTH: "relative strength",
  SECTOR_PEER: "sector",
  FUNDAMENTAL: "fundamentals",
  NEWS_CATALYST: "news",
  MACRO: "macro context",
  MARKET_REGIME: "market regime",
  HISTORICAL_BEHAVIOR: "historical behavior",
  PORTFOLIO_PERSONAL: "personal fit",
};

function label(family: string): string {
  return FAMILY_LABEL[family] ?? family.toLowerCase();
}

function isWorsening(previous: FamilyDominance, current: FamilyDominance): boolean {
  const rank: Record<FamilyDominance, number> = {
    SUPPORTIVE: 3,
    MIXED: 2,
    NEUTRAL: 1,
    UNAVAILABLE: 1,
    CONTRADICTORY: 0,
  };
  return rank[current] < rank[previous];
}

function isImproving(previous: FamilyDominance, current: FamilyDominance): boolean {
  return isWorsening(current, previous);
}

/**
 * Compares two family-state sets (same family list, different observation)
 * and produces plain-language deltas — new support, lost support, aged-out
 * evidence, new/strengthened contradictions.
 */
export function buildFamilyChangeReasons(
  previous: EvidenceFamilyState[],
  current: EvidenceFamilyState[],
): string[] {
  const previousByFamily = new Map(previous.map((state) => [state.family, state]));
  const reasons: string[] = [];

  for (const currentState of current) {
    if (!MARKET_TRUTH_FAMILIES.includes(currentState.family)) continue;
    const previousState = previousByFamily.get(currentState.family);
    if (!previousState) continue;
    if (previousState.dominantDirection === currentState.dominantDirection) continue;

    const familyLabel = label(currentState.family);

    if (currentState.dominantDirection === "CONTRADICTORY" && previousState.dominantDirection !== "CONTRADICTORY") {
      reasons.push(`${familyLabel} turned contradictory (was ${previousState.dominantDirection.toLowerCase()})`);
    } else if (
      currentState.dominantDirection === "UNAVAILABLE" &&
      (previousState.dominantDirection === "SUPPORTIVE" || previousState.dominantDirection === "MIXED")
    ) {
      reasons.push(`${familyLabel} evidence aged out (was supportive, no longer usable)`);
    } else if (
      currentState.dominantDirection === "SUPPORTIVE" &&
      previousState.dominantDirection !== "SUPPORTIVE"
    ) {
      reasons.push(`${familyLabel} newly confirms the thesis`);
    } else if (isWorsening(previousState.dominantDirection, currentState.dominantDirection)) {
      reasons.push(`${familyLabel} confirmation weakened (${previousState.dominantDirection.toLowerCase()} → ${currentState.dominantDirection.toLowerCase()})`);
    } else if (isImproving(previousState.dominantDirection, currentState.dominantDirection)) {
      reasons.push(`${familyLabel} improved (${previousState.dominantDirection.toLowerCase()} → ${currentState.dominantDirection.toLowerCase()})`);
    }
  }

  return reasons;
}

export function buildScoreChangeReasons(params: {
  previousAgreementScore: number;
  currentAgreementScore: number;
  previousSeverity: ContradictionSeverityLevel;
  currentSeverity: ContradictionSeverityLevel;
}): string[] {
  const reasons: string[] = [];
  const agreementDelta = params.currentAgreementScore - params.previousAgreementScore;
  if (Math.abs(agreementDelta) >= 10) {
    reasons.push(
      `agreement ${agreementDelta > 0 ? "rose" : "fell"} from ${params.previousAgreementScore} to ${params.currentAgreementScore}`,
    );
  }
  if (params.previousSeverity !== params.currentSeverity) {
    reasons.push(`contradiction severity changed from ${params.previousSeverity} to ${params.currentSeverity}`);
  }
  return reasons;
}

/** The one entry point `thesis-health.ts` calls — `null` previous means "first-ever evaluation," an honest, distinct case from "nothing changed." */
export function buildChangeReasons(params: {
  previousFamilyStates: EvidenceFamilyState[] | null;
  currentFamilyStates: EvidenceFamilyState[];
  previousAgreementScore: number | null;
  currentAgreementScore: number;
  previousSeverity: ContradictionSeverityLevel | null;
  currentSeverity: ContradictionSeverityLevel;
}): string[] {
  if (!params.previousFamilyStates || params.previousAgreementScore === null || params.previousSeverity === null) {
    return [];
  }

  return [
    ...buildFamilyChangeReasons(params.previousFamilyStates, params.currentFamilyStates),
    ...buildScoreChangeReasons({
      previousAgreementScore: params.previousAgreementScore,
      currentAgreementScore: params.currentAgreementScore,
      previousSeverity: params.previousSeverity,
      currentSeverity: params.currentSeverity,
    }),
  ];
}
