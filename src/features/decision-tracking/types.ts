import type {
  HumanAction,
  HumanActionConfidenceBand,
  HumanActionUrgency,
} from "@/features/human-action-engine/types";
import type { DecisionBasis } from "@/features/human-action-engine/decision-basis";
import type {
  AgreementBand,
  ContradictionSeverityLevel,
  ThesisHealthState,
  ThesisHealthTrend,
} from "@/features/evidence-engine/health-types";

/**
 * Position Protection & Decision Tracking V1 — the durable memory layer the
 * Human Action Engine (`features/human-action-engine`) needs to answer "what
 * changed since the last check" WITHOUT requiring a browser visit. Two
 * shapes, mirroring the already-proven Radar Engine persistence split
 * (`radar_situations` current-state / `radar_history` append-only, see
 * `supabase/migrations/20260810000000_radar_engine_persistence.sql`):
 *
 * - `DecisionSnapshot`: ONE row per (userId, symbol) — "what does Wavjor
 *   think about this symbol right now," upserted every evaluation.
 * - `DecisionTransition`: append-only, one row per MATERIAL action change —
 *   "why did it change." A no-op re-evaluation (HOLD -> HOLD, confidence
 *   wobble, internal health drift that doesn't flip the action) updates the
 *   snapshot but never appends a transition (Phase 9/33/40 — no history
 *   spam).
 *
 * Deliberately does NOT persist `EvidenceFamilyState[]` (V2.2's richer
 * per-family read) — only the small, score-level `ThesisHealthSnapshot`
 * fields the task's own conceptual `DecisionSnapshot` lists. This means
 * `ThesisHealth.rapidDeterioration`'s family-flip path and per-family change
 * text degrade to their coarser, still-real severity-rank/score-delta paths
 * (see `snapshot-builder.ts`'s `toThesisHealthComparisonInput` doc comment
 * and the final report's REMAINING_GAPS) — a deliberate scope line, not an
 * oversight: "Do not persist giant duplicated EvidenceBundles unless
 * required" (Phase 2), and the action-level trend/materiality/hysteresis
 * this task's own acceptance tests exercise only ever read `score`/`state`/
 * `contradictionSeverity`, never raw family states.
 */

export type ProfitState = "LOSS" | "NEAR_FLAT" | "PROFIT";

const NEAR_FLAT_BAND_PERCENT = 1; // |P/L%| < 1 -> NEAR_FLAT, never a trigger input on its own (Phase 15)

export function classifyProfitState(unrealizedPLPercent: number | null): ProfitState | null {
  if (unrealizedPLPercent === null) return null;
  if (Math.abs(unrealizedPLPercent) < NEAR_FLAT_BAND_PERCENT) return "NEAR_FLAT";
  return unrealizedPLPercent > 0 ? "PROFIT" : "LOSS";
}

/** Phase 23 — deterministic, deliberately small vocabulary ("do not create hundreds of codes"). */
export type DecisionEventReasonCode =
  | "INITIAL_STATE"
  | "THESIS_HEALTH_IMPROVED"
  | "THESIS_HEALTH_DETERIORATED"
  | "THESIS_INVALIDATING"
  | "THESIS_RECOVERY"
  | "EVIDENCE_AGREEMENT_IMPROVED"
  | "EVIDENCE_AGREEMENT_WEAKENED"
  | "CONTRADICTION_INCREASED"
  | "CRITICAL_CONTRADICTION_APPEARED"
  | "CONTRADICTION_RESOLVED"
  | "COVERAGE_IMPROVED"
  | "COVERAGE_DROPPED"
  | "PROFIT_PROTECTION"
  | "LOSS_PROTECTION"
  | "CONCENTRATION_RISK"
  | "RISK_PROFILE_MISMATCH"
  | "PROFILE_COMPLETED"
  | "PROFILE_POLICY_CHANGED"
  | "POSITION_OPENED"
  | "POSITION_CLOSED"
  | "COST_BASIS_BECAME_KNOWN"
  | "CONFIRMATION_REACHED"
  | "CONFIRMATION_LOST"
  | "STABLE_NO_CHANGE"
  /** Cash / Deployable Capital V1 Phase 32/33/34 — a transition driven purely by the user's deployable-capital status changing, kept distinct from every market/evidence-driven code above so a capital-only change is never mislabeled as "confirmation weakened"/"evidence improved". */
  | "DEPLOYABLE_CAPITAL_AVAILABLE"
  | "DEPLOYABLE_CAPITAL_UNAVAILABLE"
  | "DEPLOYABLE_CAPITAL_UNKNOWN";

/** Phase 5 — severity of a MATERIAL action transition. */
export type DecisionEventSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

/**
 * Phase 2 — the durable, compact "what does Wavjor think right now" record.
 * `version` is a simple per-(user,symbol) monotonic counter (1, 2, 3, ...)
 * bumped on EVERY evaluation (material or not) — it is the identity/
 * out-of-order guard `repository.ts` upserts against (Phase 38/39), and the
 * source of the deterministic transition `eventId` (`<userId>:<symbol>:t:<version>`).
 */
export type DecisionSnapshot = {
  version: number;
  userId: string;
  symbol: string;

  action: HumanAction;
  humanActionConfidence: HumanActionConfidenceBand;
  humanActionConfidenceScore: number;
  urgency: HumanActionUrgency;

  thesisHealthState: ThesisHealthState;
  thesisHealthTrend: ThesisHealthTrend;
  thesisHealthScore: number;

  /**
   * Dashboard Intelligence Consolidation V2 — the Human Action Engine's own
   * primary plain-language reason and watch-next list, copied verbatim at
   * snapshot-build time (`snapshot-builder.ts`). Storing these (rather than
   * re-deriving them, or re-running `buildHumanActionDecisionFromRadarSituation`)
   * lets the Dashboard's "Today" composer render a real reason/watch-next
   * directly from a persisted snapshot with zero recomputation — the exact
   * text `human-action-engine/presentation.ts` would have produced from the
   * same decision. No migration needed: both fields live only inside the
   * existing `payload jsonb` column, never a new indexed column.
   */
  reason: string;
  watchNext: string[];

  /**
   * Production Decision Consistency Fix — the remaining fields
   * `human-action-engine/presentation.ts`'s `HumanActionPresentation` needs
   * that weren't previously persisted, copied verbatim at snapshot-build
   * time (same discipline as `reason`/`watchNext` above): every surface can
   * now build a full, coherent presentation directly from this ONE
   * canonical snapshot instead of independently recomputing
   * `HumanActionDecision` (which, lacking this snapshot's `previous`
   * context, could reach a different action via `stability.ts`'s hysteresis
   * than the persisted truth — the root cause of the same symbol showing
   * `CONSIDER_SELLING` on one surface and `WAIT` on another). No migration
   * needed: all three fields live only inside the existing `payload jsonb`
   * column.
   */
  supportingReasons: string[];
  cautionReasons: string[];
  /** Mirrors `HumanActionDecision.criticalOverrideApplied` verbatim — lets a confidence-presentation layer distinguish a legitimate, decisive critical-override low score from a genuinely-unavailable one (never render a bare misleading "0%"). */
  criticalOverrideApplied: boolean;
  /** Production Semantic + Risk-Fit Cleanup V1 Phase 2 — mirrors `HumanActionDecision.decisionBasis` verbatim, so the canonical snapshot-sourced presentation can show "why" (market/personal/position/concentration/capital) without recomputing. */
  decisionBasis: DecisionBasis;
  /**
   * Opportunities staleness audit Part C — mirrors `HumanActionDecision.stabilityHeld`
   * verbatim, so the canonical snapshot-sourced presentation (the path every
   * real production card takes) can render a truthful, SEPARATE "no change
   * since last check" status instead of that fact silently overwriting
   * `reason` (the historical bug: `reason` became "Nothing has changed..."
   * whenever this was true, discarding why the action existed at all).
   * Legacy rows predating this field normalize to `false` — never claims a
   * hold that wasn't recorded.
   */
  stabilityHeld: boolean;

  evidenceAgreementBand: AgreementBand;
  /** Raw 0-100 — needed to reconstruct a real `ThesisHealthSnapshot.agreementScore` for change-reason text; the band alone can't. */
  evidenceAgreementScore: number;
  evidenceCoverageFamilyCount: number;
  contradictionSeverity: ContradictionSeverityLevel;

  owned: boolean;

  /** Cash / Deployable Capital V1 — mirrors `HumanActionDecision.personalContext.hasDeployableCapital` verbatim (`null` = unknown, never conflated with a confirmed `false`) so a capital-driven transition can be told apart from a market-driven one (Phase 32/33). */
  hasDeployableCapital: boolean | null;

  /** `null` whenever cost basis is unknown/estimated (Phase 44 — never fabricated P/L). */
  positionPlPercent: number | null;
  positionWeightPercent: number | null;
  costBasisKnown: boolean;

  /**
   * Deterministic fingerprint of the profile fields that affect the action
   * policy (`riskProfile|horizon|activityStyle|lossTolerance|profitProtectionStyle|concentrationTolerance|decisionReady`)
   * — Phase 42's "distinguish a profile-driven action change from a
   * market-driven one" without persisting the whole profile object.
   */
  profileFingerprint: string | null;

  observedAt: string;
  /** Last evaluation where `action` differed from the immediately preceding snapshot's `action` (Phase 34). */
  actionChangedAt: string;
  /** Last evaluation where `thesisHealthState` or `thesisHealthTrend` differed from the immediately preceding snapshot (Phase 34). */
  thesisChangedAt: string;
  /** Last evaluation where `owned` or `costBasisKnown` differed from the immediately preceding snapshot (Phase 34). */
  positionContextChangedAt: string;

  primaryReasonCode: DecisionEventReasonCode | null;

  /**
   * Research Gap Closure (Pre-Phase-31 completion pass) — mirrors
   * `HUMAN_ACTION_ENGINE_VERSION` (`human-action-engine/builder.ts`)
   * verbatim at snapshot-build time. A real gap: without this, a future
   * policy-version change (Phase 24's Experiment Framework will eventually
   * need exactly this) couldn't tell a decision made under the old logic
   * apart from one made under the new logic just by looking at the
   * snapshot. No migration needed — lives only in the existing `payload
   * jsonb` column. Legacy rows predating this field normalize to `1`
   * (`snapshot-normalize.ts`) — the only version that has ever run in
   * production, an honest backfill, not a guess.
   */
  engineVersion: number;
};

/**
 * Phase 3 — the canonical transition record. Only ever constructed for
 * `material: true` comparisons are actually PERSISTED as a `DecisionTransition`
 * row (Phase 33/40); `compareDecisionSnapshots` in `transition.ts` still
 * returns a non-material result for every tick so a caller can inspect it
 * (e.g. for logging), it is simply never appended to history.
 */
export type DecisionTransition = {
  userId: string;
  symbol: string;
  /** `<userId>:<symbol>:t:<current.version>` — deterministic, makes a retried evaluation idempotent (Phase 39). */
  eventId: string;

  from: HumanAction | null;
  to: HumanAction;
  changed: boolean;
  material: boolean;
  severity: DecisionEventSeverity;
  reasonCodes: DecisionEventReasonCode[];
  /** Deterministic, plain-language, no LLM (Phase 24) — built from `human-action-engine/snapshot.ts`'s `buildActionChangeReason` plus an honest first-evaluation fallback. */
  explanation: string;

  occurredAt: string;
  previousObservedAt: string | null;

  thesisHealthDelta: number | null;
  pnlContext: { profitState: ProfitState; positionPlPercent: number | null } | null;

  /** Mirrors `HumanActionDecision.criticalOverrideApplied` verbatim — never re-derived. */
  criticalOverride: boolean;
  /** True when `from` was a "concerned" action (REDUCE/SELL/STAY_AWAY) and `to` is neutral-or-better (Phase 19/22/50). */
  recovery: boolean;
  ownershipChanged: boolean;
  positionContextChanged: boolean;
  profilePolicyChanged: boolean;
};

/** Phase 47 — the deterministic presentation projection a UI surface renders, never a raw `DecisionTransition`. */
export type DecisionTransitionPresentation = {
  headline: string;
  /** e.g. "Hold → Consider reducing". */
  subheadline: string;
  explanation: string;
  occurredAt: string;
  severity: DecisionEventSeverity;
  /** Production Decision Consistency Fix Phase 27/28 — the raw `to` action this transition landed on, so a consumer can guard against showing a "Changed from X" badge for a transition that's since been SUPERSEDED by a newer action change (i.e. only render it when `toAction === ` the symbol's current canonical action). */
  toAction: HumanAction;
};
