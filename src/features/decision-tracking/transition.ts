import { buildActionChangeReason } from "@/features/human-action-engine/snapshot";
import type { HumanAction, HumanActionDecision } from "@/features/human-action-engine/types";
import type { AgreementBand, ContradictionSeverityLevel } from "@/features/evidence-engine/health-types";
import { toHumanActionSnapshot } from "@/features/decision-tracking/snapshot-builder";
import { classifyProfitState } from "@/features/decision-tracking/types";
import type {
  DecisionEventReasonCode,
  DecisionEventSeverity,
  DecisionSnapshot,
  DecisionTransition,
} from "@/features/decision-tracking/types";

/**
 * Position Protection & Decision Tracking V1 Phase 4/5/8/19/23/24 — the pure
 * comparison at the heart of this whole phase. Zero I/O, zero randomness:
 * same two snapshots + the current decision always produce the identical
 * `DecisionTransition`.
 *
 * MATERIALITY RULE (Phase 4, deliberately simple): a transition is material
 * if and only if `action` changed. A confidence wobble or an internal health
 * drift that doesn't flip the action (HOLD -> HOLD, Strong/Stable ->
 * Strong/Deteriorating) is real information (still reflected in the updated
 * `DecisionSnapshot`) but is NOT a history event — see Phase 9/33/40's
 * explicit "no-op evaluation" / "no history spam" requirements. Phase 41's
 * optional separate `THESIS_HEALTH_WARNING` non-action event is deliberately
 * NOT implemented in V1 (see this feature's own report) to avoid a second,
 * competing event stream on day one.
 */

const CONCERNED_ACTIONS: ReadonlySet<HumanAction> = new Set(["CONSIDER_REDUCING", "CONSIDER_SELLING", "STAY_AWAY"]);
const NEUTRAL_OR_BETTER_ACTIONS: ReadonlySet<HumanAction> = new Set([
  "HOLD",
  "CONSIDER_ADDING",
  "WAIT",
  "CONSIDER_BUYING",
  "NO_ACTION_NEEDED",
]);

const AGREEMENT_RANK: Record<AgreementBand, number> = { VERY_LOW: 0, LOW: 1, MIXED: 2, HIGH: 3, VERY_HIGH: 4 };
const SEVERITY_RANK: Record<ContradictionSeverityLevel, number> = {
  NONE: 0,
  MINOR: 1,
  MODERATE: 2,
  STRONG: 3,
  CRITICAL: 4,
};

/** Phase 5 — deterministic severity, using the task's own named examples as the explicit high-confidence pairs and a safe MEDIUM default for every other real action change. */
function classifySeverity(from: HumanAction, to: HumanAction, criticalOverride: boolean): DecisionEventSeverity {
  if (from === to) return "LOW";
  if (criticalOverride || to === "CONSIDER_SELLING") return "CRITICAL";

  const HIGH_PAIRS: [HumanAction, HumanAction][] = [
    ["WAIT", "CONSIDER_BUYING"],
    ["HOLD", "CONSIDER_REDUCING"],
    ["CONSIDER_REDUCING", "HOLD"],
    ["CONSIDER_BUYING", "WAIT"],
    ["CONSIDER_REDUCING", "CONSIDER_SELLING"],
  ];
  if (HIGH_PAIRS.some(([pairFrom, pairTo]) => pairFrom === from && pairTo === to)) return "HIGH";

  return "MEDIUM";
}

function deriveReasonCodes(
  previous: DecisionSnapshot,
  current: DecisionSnapshot,
  recovery: boolean,
): DecisionEventReasonCode[] {
  const codes: DecisionEventReasonCode[] = [];

  if (previous.owned !== current.owned) codes.push(current.owned ? "POSITION_OPENED" : "POSITION_CLOSED");
  if (!previous.costBasisKnown && current.costBasisKnown) codes.push("COST_BASIS_BECAME_KNOWN");
  if (previous.profileFingerprint !== null && previous.profileFingerprint !== current.profileFingerprint) {
    codes.push("PROFILE_POLICY_CHANGED");
  }
  if (current.thesisHealthState === "INVALIDATING" && previous.thesisHealthState !== "INVALIDATING") {
    codes.push("THESIS_INVALIDATING");
  }
  if (recovery) codes.push("THESIS_RECOVERY");

  const scoreDelta = current.thesisHealthScore - previous.thesisHealthScore;
  if (scoreDelta >= 5) codes.push("THESIS_HEALTH_IMPROVED");
  else if (scoreDelta <= -5) codes.push("THESIS_HEALTH_DETERIORATED");

  if (current.evidenceAgreementBand !== previous.evidenceAgreementBand) {
    codes.push(
      AGREEMENT_RANK[current.evidenceAgreementBand] > AGREEMENT_RANK[previous.evidenceAgreementBand]
        ? "EVIDENCE_AGREEMENT_IMPROVED"
        : "EVIDENCE_AGREEMENT_WEAKENED",
    );
  }

  if (SEVERITY_RANK[current.contradictionSeverity] > SEVERITY_RANK[previous.contradictionSeverity]) {
    codes.push(current.contradictionSeverity === "CRITICAL" ? "CRITICAL_CONTRADICTION_APPEARED" : "CONTRADICTION_INCREASED");
  } else if (SEVERITY_RANK[current.contradictionSeverity] < SEVERITY_RANK[previous.contradictionSeverity]) {
    codes.push("CONTRADICTION_RESOLVED");
  }

  if (current.evidenceCoverageFamilyCount > previous.evidenceCoverageFamilyCount) codes.push("COVERAGE_IMPROVED");
  else if (current.evidenceCoverageFamilyCount < previous.evidenceCoverageFamilyCount) codes.push("COVERAGE_DROPPED");

  // Cash / Deployable Capital V1 Phase 32/33 — checked BEFORE the
  // "guarantee non-empty" fallback below so a capital-only change (market
  // evidence held constant, scoreDelta === 0) is never mislabeled as
  // THESIS_HEALTH_IMPROVED/DETERIORATED just because codes would otherwise
  // be empty.
  if (previous.hasDeployableCapital !== current.hasDeployableCapital) {
    if (current.hasDeployableCapital === true) codes.push("DEPLOYABLE_CAPITAL_AVAILABLE");
    else if (current.hasDeployableCapital === false) codes.push("DEPLOYABLE_CAPITAL_UNAVAILABLE");
    else codes.push("DEPLOYABLE_CAPITAL_UNKNOWN");
  }

  if (
    (current.action === "CONSIDER_REDUCING" || current.action === "CONSIDER_SELLING") &&
    current.positionPlPercent !== null
  ) {
    codes.push(current.positionPlPercent > 0 ? "PROFIT_PROTECTION" : "LOSS_PROTECTION");
  }

  // Guarantee a material transition is never left with zero explanation
  // codes (e.g. a concentration/risk-alignment-only driven change) — falls
  // back to the honest score-direction signal.
  if (codes.length === 0) {
    codes.push(scoreDelta >= 0 ? "THESIS_HEALTH_IMPROVED" : "THESIS_HEALTH_DETERIORATED");
  }

  return codes;
}

function pnlContextOf(current: DecisionSnapshot): DecisionTransition["pnlContext"] {
  const profitState = classifyProfitState(current.positionPlPercent);
  if (profitState === null) return null;
  return { profitState, positionPlPercent: current.positionPlPercent };
}

/**
 * Phase 8 — the honest FIRST-EVALUATION result: `from: null`,
 * `material: false`, `reasonCodes: ["INITIAL_STATE"]`. Never claims
 * deterioration/improvement against a baseline that doesn't exist.
 */
function baselineTransition(current: DecisionSnapshot, decision: HumanActionDecision): DecisionTransition {
  return {
    userId: current.userId,
    symbol: current.symbol,
    eventId: `${current.userId}:${current.symbol}:t:${current.version}`,
    from: null,
    to: current.action,
    changed: false,
    material: false,
    severity: "LOW",
    reasonCodes: ["INITIAL_STATE"],
    explanation: `Current thesis health is ${current.thesisHealthState.toLowerCase().replace(/_/g, " ")}.`,
    occurredAt: current.observedAt,
    previousObservedAt: null,
    thesisHealthDelta: null,
    pnlContext: pnlContextOf(current),
    criticalOverride: decision.criticalOverrideApplied,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
  };
}

export function compareDecisionSnapshots(params: {
  previous: DecisionSnapshot | null;
  current: DecisionSnapshot;
  decision: HumanActionDecision;
}): DecisionTransition {
  const { previous, current, decision } = params;
  if (!previous) return baselineTransition(current, decision);

  const changed = previous.action !== current.action;
  const recovery =
    changed && CONCERNED_ACTIONS.has(previous.action) && NEUTRAL_OR_BETTER_ACTIONS.has(current.action);
  const ownershipChanged = previous.owned !== current.owned;
  const positionContextChanged = ownershipChanged || previous.costBasisKnown !== current.costBasisKnown;
  const profilePolicyChanged =
    previous.profileFingerprint !== null && previous.profileFingerprint !== current.profileFingerprint;
  const material = changed;

  const explanation = material
    ? (buildActionChangeReason(toHumanActionSnapshot(previous), decision) ?? decision.reason)
    : "Nothing has changed meaningfully since the last check.";

  return {
    userId: current.userId,
    symbol: current.symbol,
    eventId: `${current.userId}:${current.symbol}:t:${current.version}`,
    from: previous.action,
    to: current.action,
    changed,
    material,
    severity: classifySeverity(previous.action, current.action, decision.criticalOverrideApplied),
    reasonCodes: material ? deriveReasonCodes(previous, current, recovery) : ["STABLE_NO_CHANGE"],
    explanation,
    occurredAt: current.observedAt,
    previousObservedAt: previous.observedAt,
    thesisHealthDelta: current.thesisHealthScore - previous.thesisHealthScore,
    pnlContext: pnlContextOf(current),
    criticalOverride: decision.criticalOverrideApplied,
    recovery,
    ownershipChanged,
    positionContextChanged,
    profilePolicyChanged,
  };
}
