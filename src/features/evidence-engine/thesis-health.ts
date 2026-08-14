import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import type { EvidenceBundle } from "@/features/evidence-engine/types";
import { computeFamilyStates, FRESHNESS_WEIGHT, RELIABILITY_WEIGHT } from "@/features/evidence-engine/family-state";
import { computeEvidenceAgreement } from "@/features/evidence-engine/agreement";
import { computeContradictionSeverity } from "@/features/evidence-engine/contradiction-severity";
import { isCriticalFamilyForHorizon } from "@/features/evidence-engine/horizon-weights";
import { materialityOf } from "@/features/evidence-engine/materiality";
import { buildChangeReasons } from "@/features/evidence-engine/change-reasons";
import { MARKET_TRUTH_FAMILIES } from "@/features/evidence-engine/health-types";
import type {
  ContradictionSeverityLevel,
  EvidenceFamilyState,
  ThesisHealth,
  ThesisHealthComparisonInput,
  ThesisHealthSnapshot,
  ThesisHealthState,
  ThesisHealthTrend,
} from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 10/19/20 — the Thesis Health composer. SHADOW
 * MODE (Phase 41/42): this is a pure function, called by nothing in
 * production — `thesis-lifecycle/interpreter.ts` remains the sole
 * authority over the real `ThesisState` transitions the app acts on. See
 * `lifecycle-shadow.ts` for the compatibility proof.
 *
 * Score decomposition (Phase 19 — transparent, never a dozen arbitrary
 * weights):
 *   base  = agreement×0.45 (max 45) + coverage×6/family (max 30, ~5 families)
 *         + freshnessQuality×0.15 (max 15) + reliabilityQuality×0.10 (max 10)
 *   score = clamp(base − contradictionPenalty[severity], 0, 100)
 * A CRITICAL contradiction with at least one real critical-family flip
 * force-overrides the STATE to `INVALIDATING` regardless of score (Phase 15
 * — "strong contradictions + critical condition should matter, not merely
 * lower a score slightly").
 */

const AGREEMENT_WEIGHT = 0.45;
const COVERAGE_POINTS_PER_FAMILY = 6;
const MAX_COVERAGE_CONTRIBUTION = 30;
const FRESHNESS_WEIGHT_FACTOR = 0.15;
const RELIABILITY_WEIGHT_FACTOR = 0.1;

const CONTRADICTION_PENALTY: Record<ContradictionSeverityLevel, number> = {
  NONE: 0,
  MINOR: 5,
  MODERATE: 15,
  STRONG: 30,
  CRITICAL: 50,
};

/**
 * Deliberately floors at `WEAK`, never `INVALIDATING` — a purely low score
 * (including a zero-evidence bundle, score 0) is never enough on its own to
 * earn the strongest possible label. `INVALIDATING` is reachable ONLY
 * through the explicit critical-contradiction override below (Phase 15/21:
 * a thesis with NO evidence is honestly `WEAK`/uncertain, not "invalidated"
 * — absence of support is never treated as active disconfirmation).
 */
const STATE_BANDS: { min: number; state: ThesisHealthState }[] = [
  { min: 85, state: "VERY_STRONG" },
  { min: 70, state: "STRONG" },
  { min: 50, state: "HEALTHY" },
  { min: 30, state: "FRAGILE" },
  { min: -Infinity, state: "WEAK" },
];

function bandForScore(score: number): ThesisHealthState {
  return STATE_BANDS.find((entry) => score >= entry.min)!.state;
}

function marketFamilyStates(familyStates: EvidenceFamilyState[]): EvidenceFamilyState[] {
  return familyStates.filter((state) => MARKET_TRUTH_FAMILIES.includes(state.family));
}

function coverageContribution(familyStates: EvidenceFamilyState[]): number {
  const readableCount = marketFamilyStates(familyStates).filter(
    (state) => state.dominantDirection !== "UNAVAILABLE",
  ).length;
  return Math.min(MAX_COVERAGE_CONTRIBUTION, readableCount * COVERAGE_POINTS_PER_FAMILY);
}

function freshnessQualityOf(familyStates: EvidenceFamilyState[]): number {
  const active = marketFamilyStates(familyStates).filter((state) => state.dominantDirection !== "UNAVAILABLE");
  if (active.length === 0) return 0;
  const total = active.reduce((sum, state) => sum + (FRESHNESS_WEIGHT[state.freshness] ?? 0) * 100, 0);
  return Math.round(total / active.length);
}

function reliabilityQualityOf(familyStates: EvidenceFamilyState[]): number {
  const active = marketFamilyStates(familyStates).filter((state) => state.dominantDirection !== "UNAVAILABLE");
  if (active.length === 0) return 0;
  const total = active.reduce((sum, state) => sum + RELIABILITY_WEIGHT[state.reliability] * 100, 0);
  return Math.round(total / active.length);
}

/**
 * Phase 14 — high-velocity weakening: either the contradiction severity
 * jumped by 2+ ranks in one comparison, or a horizon-critical family that
 * was genuinely SUPPORTIVE flipped straight to CONTRADICTORY (never via a
 * gentle MIXED stopover) — both are "this changed fast," not "this drifted."
 */
const SEVERITY_RANK: Record<ContradictionSeverityLevel, number> = {
  NONE: 0,
  MINOR: 1,
  MODERATE: 2,
  STRONG: 3,
  CRITICAL: 4,
};

function detectRapidDeterioration(
  previousFamilyStates: EvidenceFamilyState[],
  currentFamilyStates: EvidenceFamilyState[],
  previousSeverity: ContradictionSeverityLevel,
  currentSeverity: ContradictionSeverityLevel,
  horizon: ThesisHorizon,
): boolean {
  if (SEVERITY_RANK[currentSeverity] - SEVERITY_RANK[previousSeverity] >= 2) return true;

  const previousByFamily = new Map(previousFamilyStates.map((state) => [state.family, state]));
  return currentFamilyStates.some((current) => {
    if (!MARKET_TRUTH_FAMILIES.includes(current.family)) return false;
    if (!isCriticalFamilyForHorizon(current.family, horizon)) return false;
    if (current.dominantDirection !== "CONTRADICTORY") return false;
    const previous = previousByFamily.get(current.family);
    return previous?.dominantDirection === "SUPPORTIVE";
  });
}

export function computeThesisHealth(
  bundle: EvidenceBundle,
  horizon: ThesisHorizon,
  previous: ThesisHealthComparisonInput | null = null,
): ThesisHealth {
  const familyStates = computeFamilyStates(bundle.items);
  const agreement = computeEvidenceAgreement(familyStates, horizon);
  const contradiction = computeContradictionSeverity(familyStates, horizon);

  const freshnessQuality = freshnessQualityOf(familyStates);
  const reliabilityQuality = reliabilityQualityOf(familyStates);

  const base =
    agreement.score * AGREEMENT_WEIGHT +
    coverageContribution(familyStates) +
    freshnessQuality * FRESHNESS_WEIGHT_FACTOR +
    reliabilityQuality * RELIABILITY_WEIGHT_FACTOR;

  const penalty = CONTRADICTION_PENALTY[contradiction.severity];
  const score = Math.round(Math.min(100, Math.max(0, base - penalty)));

  const criticalOverride = contradiction.severity === "CRITICAL" && contradiction.criticalContradictions.length > 0;
  const rawState = criticalOverride ? "INVALIDATING" : bandForScore(score);

  const supportiveFamilies = agreement.supportingFamilies;

  if (!previous) {
    return {
      score,
      state: rawState,
      trend: "STABLE",
      agreement,
      coverage: bundle.coverage,
      contradiction,
      supportiveFamilies,
      contradictingFamilies: contradiction.contradictingFamilies,
      criticalContradictions: contradiction.criticalContradictions,
      freshnessQuality,
      previousScore: null,
      delta: null,
      materiality: null,
      rapidDeterioration: false,
      reasons: [],
      horizon,
      asOf: bundle.asOf,
    };
  }

  const delta = score - previous.snapshot.score;
  const materiality = materialityOf(delta);
  // Hysteresis (Phase 30): a MINOR delta never flips the reported state,
  // UNLESS a genuine critical override is (or was) in play — safety-critical
  // information is never suppressed by a stability buffer.
  const wasCriticalOverride = previous.snapshot.state === "INVALIDATING";
  const state =
    materiality === "MINOR" && !criticalOverride && !wasCriticalOverride ? previous.snapshot.state : rawState;

  const rapid =
    delta < 0 &&
    detectRapidDeterioration(
      previous.familyStates,
      familyStates,
      previous.snapshot.contradictionSeverity,
      contradiction.severity,
      horizon,
    );

  let trend: ThesisHealthTrend;
  if (materiality === "MINOR") trend = "STABLE";
  else if (delta > 0) trend = "IMPROVING";
  else trend = rapid || materiality === "MAJOR" ? "RAPIDLY_DETERIORATING" : "DETERIORATING";

  const reasons = buildChangeReasons({
    previousFamilyStates: previous.familyStates,
    currentFamilyStates: familyStates,
    previousAgreementScore: previous.snapshot.agreementScore,
    currentAgreementScore: agreement.score,
    previousSeverity: previous.snapshot.contradictionSeverity,
    currentSeverity: contradiction.severity,
  });

  return {
    score,
    state,
    trend,
    agreement,
    coverage: bundle.coverage,
    contradiction,
    supportiveFamilies,
    contradictingFamilies: contradiction.contradictingFamilies,
    criticalContradictions: contradiction.criticalContradictions,
    freshnessQuality,
    previousScore: previous.snapshot.score,
    delta,
    materiality,
    rapidDeterioration: trend === "RAPIDLY_DETERIORATING",
    reasons,
    horizon,
    asOf: bundle.asOf,
  };
}

/** Phase 18 — projects a computed `ThesisHealth` down to the small, persistable snapshot shape. */
export function toThesisHealthSnapshot(health: ThesisHealth, bundle: EvidenceBundle): ThesisHealthSnapshot {
  return {
    score: health.score,
    state: health.state,
    agreementScore: health.agreement.score,
    coverageCount: bundle.coverage.independentFamilyCount,
    contradictionSeverity: health.contradiction.severity,
    observedAt: bundle.asOf,
    evidenceBundleVersion: bundle.version,
  };
}
