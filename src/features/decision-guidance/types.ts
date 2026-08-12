import type { CauseSnapshot } from "@/features/cause-attribution/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type { PersonalRelevanceAssessment, RiskProfile } from "@/features/personal-relevance/types";
import type {
  RadarEvidenceQuality,
  RadarFreshnessState,
  RadarSignalLink,
} from "@/features/radar-engine/types";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { ThesisSnapshot } from "@/features/thesis-lifecycle/types";

/**
 * Market Intelligence V2 Phase 6 — Setup Quality, Personal Action
 * Confidence, and Decision Guidance. Three deliberately SEPARATE questions
 * (per the phase spec):
 *   - Setup Quality: "How good is the market setup?" — objective, no
 *     personal input at all.
 *   - Action Confidence: "How confidently can Wavjor guide THIS user?" —
 *     Setup Quality plus personal relevance/risk/horizon fit.
 *   - Decision Guidance: "What should the user consider doing?" — a
 *     deterministic action derived from the two scores above plus
 *     ownership/concentration facts.
 *
 * A read-only, purely additive layer over the (frozen) Radar Engine +
 * Thesis Lifecycle + Personal Relevance output, following the exact
 * layering pattern Phase 3L/4/5 already established — this module computes
 * zero market truth and zero personal relevance itself; it only reads
 * already-decided fields and combines them deterministically.
 *
 * Direct BUY/SELL/STRONG_BUY/STRONG_SELL instructions are NEVER emitted by
 * this module (`DecisionGuidanceAction` has no such value). `StrongAction`
 * groundwork exists so a future phase can activate it without a type
 * change, but `StrongActionEligibility` never resolves to `"ELIGIBLE"` in
 * this phase (see `decision.ts`'s doc comment) — that requires a genuine,
 * currently-unresolved legal/product policy decision this phase
 * deliberately does not make.
 */

export type SetupQualityBand =
  "IGNORE" | "WATCHING" | "EARLY_SETUP" | "HIGH_QUALITY" | "EXCEPTIONAL";

export type SetupQualityAssessment = {
  /** 0-100, deterministic — see `setup-quality.ts` for the exact formula. Meaningless (0) when a hard gate applies; read `band`, not `score`, for display. */
  score: number;
  band: SetupQualityBand;
  /** True when a hard gate (simulated evidence, non-evidentiary provenance, unknown direction, or stale/unknown freshness) forced `band: "IGNORE"` regardless of score. */
  hardGateApplied: boolean;
  reasonCodes: string[];
};

export type ActionConfidenceBand = "LOW" | "MODERATE" | "HIGH";

export type ActionConfidenceAssessment = {
  /** 0-100, deterministic — see `action-confidence.ts`. */
  score: number;
  band: ActionConfidenceBand;
  reasonCodes: string[];
};

export type DecisionGuidanceAction =
  | "NO_ACTION"
  | "MONITOR"
  | "INVESTIGATE"
  | "WAIT_FOR_CONFIRMATION"
  | "REVIEW_POSITION"
  | "REVIEW_RISK";

/** Groundwork only — never emitted as `DecisionGuidanceAction` in this phase. */
export type StrongAction = "BUY" | "ADD" | "REDUCE" | "SELL";

export type StrongActionEligibility =
  | "ELIGIBLE"
  | "BLOCKED_INSUFFICIENT_EVIDENCE"
  | "BLOCKED_RISK"
  | "BLOCKED_POLICY"
  | "BLOCKED_COVERAGE";

export type PositionSizingGuidance =
  | {
      status: "AVAILABLE";
      /** A deterministic risk-profile ceiling (0-100), not a "buy N shares" recommendation — see `MAX_POSITION_WEIGHT_BY_RISK_PROFILE`. */
      maxWeightPercent: number;
      /** Real current portfolio weight (0 when not held) — copied from `PersonalRelevanceAssessment.portfolioWeightPercent`, never re-derived. */
      currentWeightPercent: number;
      /** `max(0, maxWeightPercent - currentWeightPercent)`. */
      headroomPercent: number;
      reasonCodes: string[];
    }
  | { status: "POSITION_SIZE_UNAVAILABLE"; reasonCodes: string[] };

export type DecisionGuidanceAssessment = {
  setupQuality: SetupQualityAssessment;
  actionConfidence: ActionConfidenceAssessment;
  action: DecisionGuidanceAction;
  strongActionEligibility: StrongActionEligibility;
  positionSizing: PositionSizingGuidance;
  reasonCodes: string[];
};

/** Already-decided situation truth this module reads but never recomputes. */
export type DecisionGuidanceTruthInput = {
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
  direction: FinancialEventDirection;
  freshness: RadarFreshnessState;
  evidenceQuality: RadarEvidenceQuality;
  signalLink: RadarSignalLink | null;
  cause: CauseSnapshot | null;
  thesis: ThesisSnapshot | null;
};

export type DecisionGuidanceInput = DecisionGuidanceTruthInput & {
  /** `null` when the Personal Relevance layer (Phase 5) did not run for this record. */
  personalRelevance: PersonalRelevanceAssessment | null;
  riskProfile: RiskProfile;
};
