import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import type {
  EvidenceCoverage,
  EvidenceFamily,
  EvidenceFreshnessState,
  EvidenceItem,
  EvidenceReliabilityBand,
} from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.2 — Agreement, Contradiction Severity, and Thesis
 * Health. Everything here is a further deterministic projection over V2.1's
 * `EvidenceBundle` (`types.ts`) — no new evidence source, no new provider/
 * LLM call, and (per this task's own instruction) no wiring into the
 * existing, battle-tested `thesis-lifecycle/interpreter.ts` state machine.
 * `computeThesisHealth()` (`thesis-health.ts`) runs in SHADOW MODE: it is a
 * pure function nothing in production calls, callable from tests/dev
 * preview only. See `lifecycle-shadow.ts` for the compatibility proof this
 * task's Phase 41/42 asks for.
 *
 * CORE PRINCIPLE (restated from the task spec): every computation here
 * operates at the INDEPENDENT FAMILY level, never raw item count — five
 * momentum-derived items are still one `PRICE_MOMENTUM` family, exactly as
 * V2.1's `EvidenceCoverage.independentFamilyCount` already established.
 *
 * OBJECTIVE VS PERSONAL (Phase 24): `PORTFOLIO_PERSONAL` evidence answers
 * "does this fit THIS user," never "is the market thesis true." Every
 * function in this file that computes agreement/contradiction/health
 * excludes `PORTFOLIO_PERSONAL` from its family set — see
 * `MARKET_TRUTH_FAMILIES` below. A `NOT_ALIGNED_WITH_YOUR_RISK_PROFILE`
 * item can never lower objective Thesis Health.
 */

/** Every family except `PORTFOLIO_PERSONAL` — the objective "is this thesis true" family set. */
export const MARKET_TRUTH_FAMILIES: EvidenceFamily[] = [
  "PRICE_MOMENTUM",
  "VOLUME_LIQUIDITY",
  "VOLATILITY",
  "RELATIVE_STRENGTH",
  "SECTOR_PEER",
  "FUNDAMENTAL",
  "NEWS_CATALYST",
  "MACRO",
  "MARKET_REGIME",
  "HISTORICAL_BEHAVIOR",
];

// ---------------------------------------------------------------------------
// Phase 2/3 — family-level aggregation
// ---------------------------------------------------------------------------

export type FamilyDominance = "SUPPORTIVE" | "CONTRADICTORY" | "MIXED" | "NEUTRAL" | "UNAVAILABLE";

export type EvidenceFamilyState = {
  family: EvidenceFamily;
  /** Strongest single SUPPORTIVE item's effective strength (strength × reliability × freshness weight), 0-100. Max, never sum — correlated items within one family must not inflate this (Phase 21). */
  supportiveStrength: number;
  contradictoryStrength: number;
  neutralStrength: number;
  dominantDirection: FamilyDominance;
  /** The reliability band of whichever item set the dominant direction; `UNKNOWN` when unavailable. */
  reliability: EvidenceReliabilityBand;
  /** The best (freshest) freshness state among items still contributing (non-EXPIRED) to the dominant direction; `UNKNOWN` when unavailable. */
  freshness: EvidenceFreshnessState;
  evidenceCount: number;
  /** Items whose effective strength is > 0 — i.e. not EXPIRED, still genuinely contributing (Phase 22). */
  activeEvidenceCount: number;
  strongestSupportiveEvidence: EvidenceItem | null;
  strongestContradictoryEvidence: EvidenceItem | null;
  /** 0-100 — how much to trust this family's own dominant read, from its reliability/freshness/active-evidence-count. 0 when UNAVAILABLE. */
  confidence: number;
};

// ---------------------------------------------------------------------------
// Phase 4/5/6 — Evidence Agreement
// ---------------------------------------------------------------------------

export type AgreementBand = "VERY_LOW" | "LOW" | "MIXED" | "HIGH" | "VERY_HIGH";

export type EvidenceAgreement = {
  score: number;
  band: AgreementBand;
  supportingFamilies: EvidenceFamily[];
  contradictingFamilies: EvidenceFamily[];
  mixedFamilies: EvidenceFamily[];
  neutralFamilies: EvidenceFamily[];
  unavailableFamilies: EvidenceFamily[];
  reasonCodes: string[];
};

// ---------------------------------------------------------------------------
// Phase 7/8/9 — Contradiction Severity
// ---------------------------------------------------------------------------

export type ContradictionSeverityLevel = "NONE" | "MINOR" | "MODERATE" | "STRONG" | "CRITICAL";

export type ContradictionAssessment = {
  severity: ContradictionSeverityLevel;
  /** All families with CONTRADICTORY dominance. */
  contradictingFamilies: EvidenceFamily[];
  /** The subset of `contradictingFamilies` that are both horizon-critical AND strong enough to materially threaten the thesis (Phase 8) — never a stale/low-reliability item (Phase 7's explicit "do not mark a stale low-reliability item as critical," structurally guaranteed since `contradictoryStrength` already zeroes/downweights those). */
  criticalContradictions: EvidenceFamily[];
  reasonCodes: string[];
};

// ---------------------------------------------------------------------------
// Phase 10/11 — Thesis Health + Trend
// ---------------------------------------------------------------------------

export type ThesisHealthState = "VERY_STRONG" | "STRONG" | "HEALTHY" | "FRAGILE" | "WEAK" | "INVALIDATING";

export type ThesisHealthTrend = "IMPROVING" | "STABLE" | "DETERIORATING" | "RAPIDLY_DETERIORATING";

export type HealthDeltaMateriality = "MINOR" | "MEANINGFUL" | "MAJOR";

/**
 * Phase 18 — the small, persistable projection a future phase could store
 * (e.g. inside `ThesisSnapshot`'s existing additive JSON payload) to enable
 * temporal comparison. This task does not persist anything — a caller
 * (test/dev preview) constructs and threads this by hand.
 */
export type ThesisHealthSnapshot = {
  score: number;
  state: ThesisHealthState;
  agreementScore: number;
  /** `EvidenceCoverage.independentFamilyCount` at the time of this snapshot — the full V2.1 count, `PORTFOLIO_PERSONAL` included, for direct comparability with `EvidenceBundle.coverage`. */
  coverageCount: number;
  contradictionSeverity: ContradictionSeverityLevel;
  observedAt: string;
  evidenceBundleVersion: number;
};

/**
 * The previous computation a caller threads into `computeThesisHealth()`
 * for temporal comparison (Phase 12/17). `snapshot` is the small
 * score-level projection (Phase 18); `familyStates` is the richer per-family
 * read needed for Phase 28's family-level change reasons and Phase 13's
 * early-deterioration example — this task does not mandate persisting
 * `familyStates` anywhere; a test/dev-preview simply keeps the array from
 * its own prior `computeFamilyStates()` call. See the final report's
 * `PERSISTENCE_MODEL`/`REMAINING_GAPS` for what a real integration would
 * still need to decide.
 */
export type ThesisHealthComparisonInput = {
  snapshot: ThesisHealthSnapshot;
  familyStates: EvidenceFamilyState[];
};

export type ThesisHealth = {
  score: number;
  state: ThesisHealthState;
  trend: ThesisHealthTrend;

  agreement: EvidenceAgreement;
  /** Verbatim `EvidenceBundle.coverage` (V2.1) — never recomputed, kept for direct compatibility/display. */
  coverage: EvidenceCoverage;
  contradiction: ContradictionAssessment;

  supportiveFamilies: EvidenceFamily[];
  contradictingFamilies: EvidenceFamily[];
  criticalContradictions: EvidenceFamily[];

  /** 0-100 — aggregate freshness quality across active market-truth families. */
  freshnessQuality: number;

  previousScore: number | null;
  delta: number | null;
  materiality: HealthDeltaMateriality | null;
  rapidDeterioration: boolean;

  /** Deterministic, empty only when there is no previous snapshot to compare against. */
  reasons: string[];

  horizon: ThesisHorizon;
  asOf: string;
};
