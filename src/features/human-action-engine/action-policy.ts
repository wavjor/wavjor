import {
  agreementAtLeast,
  derivePolicyThresholds,
  healthStateAtLeast,
  healthStateAtMost,
  setupBandAtLeast,
  type PolicyThresholds,
} from "@/features/human-action-engine/policy-thresholds";
import { evaluateProfitLossProtection } from "@/features/human-action-engine/profit-loss-protection";
import type {
  ActionReason,
  HumanAction,
  HumanActionPersonalContext,
  HumanActionThesisContext,
  PositionContext,
} from "@/features/human-action-engine/types";
import type { ThesisHealth } from "@/features/evidence-engine/health-types";

/**
 * `ThesisHealth.coverage` (V2.1's `EvidenceCoverage`) always includes
 * `PORTFOLIO_PERSONAL` — and `fromPersonalContext()` unconditionally emits
 * an ownership item for EVERY asset, held or not — so
 * `coverage.independentFamilyCount === 0` is true only when
 * `personalRelevance` was never supplied at all, never a reliable "zero
 * market evidence" signal on a real production record. `health.agreement`'s
 * own family lists are already market-truth-scoped (V2.2 excludes
 * `PORTFOLIO_PERSONAL` from them by construction) — summing them is the
 * correct "does any real market evidence exist at all" check.
 */
function hasNoMarketEvidence(health: ThesisHealth): boolean {
  const { agreement } = health;
  return (
    agreement.supportingFamilies.length === 0 &&
    agreement.contradictingFamilies.length === 0 &&
    agreement.mixedFamilies.length === 0 &&
    agreement.neutralFamilies.length === 0
  );
}

/**
 * Decision Guidance V2 Phase 9-16, 25 — the core deterministic action
 * policy. Two resolvers, one per ownership state, each structurally
 * constrained to their own allowed action set (`types.ts`'s
 * `UNOWNED_ACTIONS`/`OWNED_ACTIONS`) — an unowned asset can never reach
 * `HOLD`, an owned asset can never reach `STAY_AWAY` (Phase 4).
 *
 * CORE PRODUCT PRINCIPLE, applied concretely: every gate below reads BOTH a
 * market-truth input (`ThesisHealth`, `SetupQualityAssessment`, existing
 * Action Confidence) AND a user-context input (profile readiness, risk
 * alignment, concentration, capital) before returning an action — a strong
 * setup alone is never sufficient for `CONSIDER_BUYING`/`CONSIDER_ADDING`.
 */

export type PolicyOutcome = {
  action: HumanAction;
  reasons: ActionReason[];
  criticalOverrideApplied: boolean;
};

function outcome(action: HumanAction, reasons: ActionReason[], criticalOverrideApplied = false): PolicyOutcome {
  return { action, reasons, criticalOverrideApplied };
}

// ---------------------------------------------------------------------------
// Unowned
// ---------------------------------------------------------------------------

function meetsConsiderBuyingGate(
  thesis: HumanActionThesisContext,
  thresholds: PolicyThresholds,
): boolean {
  const { health, setupQuality, technicalActionConfidenceBand, thesisLifecycleState } = thesis;

  if (!healthStateAtLeast(health.state, thresholds.minThesisHealthStateForBuy)) return false;
  if (health.trend !== "STABLE" && health.trend !== "IMPROVING") return false;
  if (!agreementAtLeast(health.agreement.band, thresholds.minAgreementBandForBuy)) return false;
  if (health.coverage.independentFamilyCount < thresholds.minCoverageForBuy) return false;
  if (health.contradiction.severity !== "NONE" && health.contradiction.severity !== "MINOR") return false;
  if (!setupBandAtLeast(setupQuality.band, thresholds.minSetupBandForBuy)) return false;
  if (technicalActionConfidenceBand !== "HIGH") return false;

  // Thesis lifecycle: CONFIRMED always qualifies; CONFIRMING only qualifies
  // for an ACTIVE user willing to act one confirmation-step earlier — never
  // a bypass of any evidence gate above (Phase 20).
  if (thesisLifecycleState === "CONFIRMED") return true;
  if (thesisLifecycleState === "CONFIRMING" && thresholds.allowsEarlierConfirmation) return true;
  return false;
}

export function resolveUnownedAction(
  thesis: HumanActionThesisContext,
  personal: HumanActionPersonalContext,
): PolicyOutcome {
  const thresholds = derivePolicyThresholds(personal.decisionProfile);
  const { health, setupQuality } = thesis;
  const riskAlignment = personal.personalRelevance?.riskAlignment ?? "UNKNOWN";

  if (personal.assetExcluded) {
    return outcome("STAY_AWAY", [
      { category: "ASSET_EXCLUDED", text: "This asset class is one you've told Wavjor to exclude." },
    ]);
  }

  if (riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE") {
    return outcome("STAY_AWAY", [
      { category: "RISK_MISMATCH", text: "This setup is not aligned with your stated risk profile." },
    ]);
  }

  // Zero real evidence (a genuinely empty bundle) is checked BEFORE the
  // thesis-quality STAY_AWAY gate below — V2.2's own design floors a
  // zero-evidence ThesisHealth at `state: "WEAK"` (never a fabricated
  // worse label), so without this ordering a truly empty read would be
  // indistinguishable from a real, structurally unfavorable one. "Nothing
  // to act on" (Phase 16) and "real evidence says stay away" (Phase 11)
  // are different situations even though V2.2 currently reports the same
  // state for the first one.
  if (hasNoMarketEvidence(health)) {
    return outcome("NO_ACTION_NEEDED", [
      { category: "LOW_EVIDENCE_COVERAGE", text: "There's no real evidence to act on for this asset yet." },
    ]);
  }

  if (
    setupQuality.hardGateApplied ||
    health.state === "WEAK" ||
    health.state === "INVALIDATING" ||
    health.contradiction.severity === "STRONG" ||
    health.contradiction.severity === "CRITICAL"
  ) {
    return outcome("STAY_AWAY", [
      { category: "THESIS_DETERIORATING", text: "The evidence here is structurally unfavorable right now." },
    ]);
  }

  if (!personal.decisionProfile?.decisionReady) {
    return outcome("WAIT", [
      { category: "PROFILE_INCOMPLETE", text: "Complete your investment profile before Wavjor gives a stronger personalized action." },
    ]);
  }

  if (personal.hasDeployableCapital === false) {
    return outcome("WAIT", [
      { category: "CAPITAL_CONSTRAINT", text: "You don't currently have deployable capital noted for a new position." },
    ]);
  }

  if (meetsConsiderBuyingGate(thesis, thresholds)) {
    const reasons: ActionReason[] = [
      { category: "THESIS_STRONG", text: "The thesis is strong and evidence agrees across independent sources." },
      { category: "HIGH_AGREEMENT", text: `Evidence agreement is ${health.agreement.band.toLowerCase().replace("_", " ")}.` },
    ];
    if (riskAlignment === "UNKNOWN") {
      // Production Semantic + Risk-Fit Cleanup V1 — copy-only fix (no gate/
      // threshold logic touched): precise text reflecting the actual
      // missing input, never a blanket line that reads as the user's own
      // profile being incomplete (see `human-action-engine/reasons.ts`'s
      // matching caution copy for the full rationale).
      const assetSideMissing = personal.personalRelevance?.reasonCodes.includes("risk:tier-unknown") ?? false;
      reasons.push({
        category: "RISK_MISMATCH",
        text: assetSideMissing
          ? "Wavjor hasn't classified this asset's risk category yet, so it can't be compared against your risk profile."
          : "There isn't enough asset detail yet to assess how this fits your risk profile.",
      });
    }
    return outcome("CONSIDER_BUYING", reasons);
  }

  return outcome("WAIT", [
    { category: "WAITING_FOR_CONFIRMATION", text: "The setup is real but evidence isn't strong or broad enough yet." },
  ]);
}

// ---------------------------------------------------------------------------
// Owned
// ---------------------------------------------------------------------------

function meetsConsiderAddingGate(
  thesis: HumanActionThesisContext,
  personal: HumanActionPersonalContext,
  position: PositionContext,
  thresholds: PolicyThresholds,
): boolean {
  const { health, setupQuality, technicalActionConfidenceBand } = thesis;

  if (health.state !== "VERY_STRONG") return false; // harder than HOLD (Phase 13/40)
  if (health.trend !== "IMPROVING") return false;
  if (!agreementAtLeast(health.agreement.band, thresholds.minAgreementBandForBuy)) return false;
  if (health.coverage.independentFamilyCount < thresholds.minCoverageForBuy) return false;
  if (health.contradiction.severity !== "NONE" && health.contradiction.severity !== "MINOR") return false;
  if (!setupBandAtLeast(setupQuality.band, thresholds.minSetupBandForBuy)) return false;
  if (technicalActionConfidenceBand !== "HIGH") return false;
  if (position.portfolioWeightPercent >= thresholds.concentrationCeilingPercent) return false;
  if (personal.hasDeployableCapital === false) return false;
  if (personal.personalRelevance?.riskAlignment !== "ALIGNED") return false;
  return true;
}

export function resolveOwnedAction(
  thesis: HumanActionThesisContext,
  personal: HumanActionPersonalContext,
  position: PositionContext,
): PolicyOutcome {
  const thresholds = derivePolicyThresholds(personal.decisionProfile);
  const { health } = thesis;

  // Phase 32 — critical override, bypasses profile-readiness entirely.
  if (health.state === "INVALIDATING") {
    return outcome(
      "CONSIDER_SELLING",
      [{ category: "CRITICAL_CONTRADICTION", text: "A critical contradiction now invalidates this thesis." }],
      true,
    );
  }
  if (health.state === "WEAK" && (health.rapidDeterioration || health.trend === "DETERIORATING")) {
    return outcome(
      "CONSIDER_SELLING",
      [{ category: "THESIS_DETERIORATING", text: "The thesis has broken down and evidence no longer supports it." }],
      true,
    );
  }

  if (!personal.decisionProfile?.decisionReady) {
    return outcome("HOLD", [
      { category: "PROFILE_INCOMPLETE", text: "Complete your investment profile for more personalized guidance on this position." },
    ]);
  }

  const protection = evaluateProfitLossProtection(position, personal.decisionProfile, health, thresholds);
  if (protection.triggersSell) {
    return outcome("CONSIDER_SELLING", protection.reasons);
  }
  if (protection.triggersReduce) {
    return outcome("CONSIDER_REDUCING", protection.reasons);
  }

  // Phase 14/35 — a thesis-only deterioration trigger, independent of P/L.
  // Runs whenever profit/loss protection didn't already decide (either
  // because P/L is unknown/estimated, Phase 35, or the position is flat) so
  // a real, meaningful evidence deterioration on an owned position is never
  // silently ignored just because cost basis is unavailable.
  const deteriorating = health.trend === "DETERIORATING" || health.trend === "RAPIDLY_DETERIORATING";
  if (deteriorating && healthStateAtMost(health.state, thresholds.reduceTriggerHealthFloor)) {
    return outcome("CONSIDER_REDUCING", [
      { category: "THESIS_DETERIORATING", text: "Evidence for this position has weakened meaningfully." },
    ]);
  }

  if (personal.personalRelevance?.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE") {
    return outcome("CONSIDER_REDUCING", [
      { category: "RISK_MISMATCH", text: "This position no longer fits your stated risk profile." },
    ]);
  }

  if (
    position.portfolioWeightPercent > thresholds.concentrationCeilingPercent &&
    health.state !== "VERY_STRONG"
  ) {
    return outcome("CONSIDER_REDUCING", [
      { category: "CONCENTRATION_HIGH", text: "This position is a larger share of your portfolio than you said you're comfortable with." },
    ]);
  }

  if (meetsConsiderAddingGate(thesis, personal, position, thresholds)) {
    return outcome("CONSIDER_ADDING", [
      { category: "THESIS_STRONG", text: "The thesis is very strong and still improving, with room left in your position size." },
    ]);
  }

  if (hasNoMarketEvidence(health)) {
    return outcome("NO_ACTION_NEEDED", [
      { category: "LOW_EVIDENCE_COVERAGE", text: "Wavjor checked this recently. Nothing currently requires a change." },
    ]);
  }

  return outcome("HOLD", [
    { category: "THESIS_STRONG", text: "The thesis remains intact and nothing here currently requires a change." },
  ]);
}
