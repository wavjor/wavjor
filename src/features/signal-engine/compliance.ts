import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { SignalAssessment } from "@/features/signal-engine/types";

/**
 * The deterministic compliance final gate — the LAST step of every
 * assessment, and the one no code path can bypass: `assessment.ts` only
 * ever returns what this function produced, and this function RE-DERIVES
 * eligibility from the signal's own evidence rather than trusting any
 * upstream flag. No LLM is involved anywhere in this engine, so no AI
 * output can reach — let alone bypass — this gate.
 *
 * What it governs: action/presentation eligibility ONLY. It never rewrites
 * market truth (`direction`/`strength`/`evidence` pass through verbatim)
 * and never strips risk information (`invalidationConditions` pass through
 * verbatim).
 *
 * Rules enforced:
 * - no unconditional BUY/SELL: the closed `SignalActionDirection` union
 *   already makes it unrepresentable; a runtime vocabulary check re-blocks
 *   it anyway (belt and braces against future type erosion).
 * - insufficient evidence stays explicit: a signal whose own evidence does
 *   not include live, fresh support has its action forced to
 *   INSUFFICIENT_EVIDENCE.
 * - mock data can never become a live actionable recommendation: the live-
 *   support re-check counts only evidentiary, non-simulated refs.
 * - no guaranteed-return/certainty wording exists to strip — this engine
 *   emits reason codes, never prose.
 *
 * Extensibility: jurisdiction-specific policy later slots in as additional
 * deterministic checks appended to `failures` — no LLM, no policy engine in
 * this phase.
 */

/** Belt-and-braces runtime block on trade-instruction vocabulary — unrepresentable in the type union, re-checked anyway. */
const FORBIDDEN_ACTION_PATTERN = /^(STRONG_)?(BUY|SELL)$/i;

export function applyComplianceGate(assessment: SignalAssessment): SignalAssessment {
  const failures: string[] = [];

  // Re-derive live support from the evidence itself — never trust flags.
  const liveSupportCount = assessment.evidence.filter(
    (ref) =>
      ref.supportStatus === "SUPPORTING" &&
      isEvidentiaryProvenance(ref.provenance) &&
      !ref.isSimulated,
  ).length;

  if (assessment.direction === "INSUFFICIENT_EVIDENCE") {
    failures.push("compliance:market-direction-insufficient");
  }
  if (liveSupportCount === 0) {
    failures.push("compliance:no-live-supporting-evidence");
  }
  if (assessment.isSimulated) {
    failures.push("compliance:simulated-evidence-only");
  }
  if (!isEvidentiaryProvenance(assessment.provenance)) {
    failures.push("compliance:non-evidentiary-provenance");
  }
  if (assessment.freshness === "STALE" || assessment.freshness === "UNKNOWN") {
    failures.push(`compliance:freshness-${assessment.freshness.toLowerCase()}`);
  }
  if (assessment.strength.band === "NONE") {
    failures.push("compliance:no-measurable-strength");
  }
  if (FORBIDDEN_ACTION_PATTERN.test(assessment.actionDirection)) {
    failures.push("compliance:forbidden-action-vocabulary");
  }

  if (failures.length === 0) {
    return {
      ...assessment,
      compliance: { actionEligible: true, reasons: ["compliance:passed"] },
    };
  }

  return {
    ...assessment,
    // Action/presentation eligibility only — direction, strength, evidence,
    // freshness, and every invalidation condition pass through untouched.
    actionDirection: "INSUFFICIENT_EVIDENCE",
    actionReasons: [...assessment.actionReasons, "compliance:action-blocked"],
    compliance: { actionEligible: false, reasons: failures },
  };
}
