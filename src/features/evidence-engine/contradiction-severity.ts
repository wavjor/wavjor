import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import { isCriticalFamilyForHorizon } from "@/features/evidence-engine/horizon-weights";
import { MARKET_TRUTH_FAMILIES } from "@/features/evidence-engine/health-types";
import type {
  ContradictionAssessment,
  ContradictionSeverityLevel,
  EvidenceFamilyState,
} from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 7/8/9 — contradiction severity. A contradiction
 * is more serious when the contradicting family is horizon-critical, the
 * evidence is strong, fresh, and reliable, and multiple independent
 * families agree against the thesis (Phase 7). Because `contradictoryStrength`
 * (`family-state.ts`) already bakes in reliability × freshness weighting, a
 * stale or low-reliability item structurally can never produce a high
 * `threat` value — Phase 7's "do not mark a stale low-reliability item as
 * critical" falls out of the math, it isn't a separate rule to remember.
 */

/** A family only ever enters `criticalContradictions` when it is BOTH horizon-critical AND has cleared this real-strength bar (MODERATE-equivalent) — never merely because the overall severity happens to be high. */
const CRITICAL_CONTRADICTION_STRENGTH_FLOOR = 45;

/**
 * `CRITICAL` is reachable ALONE (without a second independent contradicting
 * family) only for a horizon-critical family whose contradictory strength
 * clears this near-maximum bar — a single strong-but-not-extreme critical
 * contradiction (Phase 43's example: relative strength flipping alone)
 * should read as `STRONG`, not `CRITICAL`; `CRITICAL` alone is reserved for
 * either a near-total single critical-family contradiction, or (far more
 * commonly) `contradicting.length >= 2` independent families agreeing
 * against the thesis (Phase 7's escalation rule below).
 */
const CRITICAL_ALONE_STRENGTH_FLOOR = 85;

function baseSeverityForThreat(maxThreat: number, isCriticalFamily: boolean): ContradictionSeverityLevel {
  if (maxThreat < 20) return "MINOR";
  if (maxThreat < 45) return "MODERATE";
  if (maxThreat < CRITICAL_ALONE_STRENGTH_FLOOR) return "STRONG";
  return isCriticalFamily ? "CRITICAL" : "STRONG";
}

const SEVERITY_RANK: Record<ContradictionSeverityLevel, number> = {
  NONE: 0,
  MINOR: 1,
  MODERATE: 2,
  STRONG: 3,
  CRITICAL: 4,
};
const RANK_TO_SEVERITY: ContradictionSeverityLevel[] = ["NONE", "MINOR", "MODERATE", "STRONG", "CRITICAL"];

export function computeContradictionSeverity(
  familyStates: EvidenceFamilyState[],
  horizon: ThesisHorizon,
): ContradictionAssessment {
  const contradicting = familyStates.filter(
    (state) => MARKET_TRUTH_FAMILIES.includes(state.family) && state.dominantDirection === "CONTRADICTORY",
  );

  if (contradicting.length === 0) {
    return {
      severity: "NONE",
      contradictingFamilies: [],
      criticalContradictions: [],
      reasonCodes: ["contradiction:none-detected"],
    };
  }

  const strongest = contradicting.reduce((best, state) =>
    state.contradictoryStrength > best.contradictoryStrength ? state : best,
  );
  const maxThreat = strongest.contradictoryStrength;
  const strongestIsCritical = isCriticalFamilyForHorizon(strongest.family, horizon);

  let severityRank = SEVERITY_RANK[baseSeverityForThreat(maxThreat, strongestIsCritical)];
  const reasonCodes: string[] = [`contradiction:max-threat=${Math.round(maxThreat)}`];

  // Multiple independent families agreeing against the thesis is itself
  // more serious than any single one alone (Phase 7) — escalate one level,
  // capped at CRITICAL.
  if (contradicting.length >= 2) {
    severityRank = Math.min(SEVERITY_RANK.CRITICAL, severityRank + 1);
    reasonCodes.push(`contradiction:multiple-independent-families=${contradicting.length}`);
  }

  const severity = RANK_TO_SEVERITY[severityRank];

  const criticalContradictions = contradicting
    .filter(
      (state) =>
        isCriticalFamilyForHorizon(state.family, horizon) &&
        state.contradictoryStrength >= CRITICAL_CONTRADICTION_STRENGTH_FLOOR,
    )
    .map((state) => state.family);

  if (criticalContradictions.length > 0) {
    reasonCodes.push(`contradiction:critical-families=${criticalContradictions.join(",")}`);
  }

  return {
    severity,
    contradictingFamilies: contradicting.map((state) => state.family),
    criticalContradictions,
    reasonCodes,
  };
}
