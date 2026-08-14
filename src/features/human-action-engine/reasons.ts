import type {
  ActionReason,
  HumanAction,
  HumanActionPersonalContext,
  HumanActionThesisContext,
  PositionContext,
} from "@/features/human-action-engine/types";

/**
 * Decision Guidance V2 Phase 28/29/58 — deterministic reason bundling.
 * Every string here is template-built from already-computed fields — no
 * LLM, no free text generation (Phase 28: "No LLM"). User copy stays plain
 * (Phase 58): "Evidence is weakening," never "moderate contradiction
 * severity with deteriorating thesis health."
 */

const FALLBACK_REASON_TEXT: Record<HumanAction, string> = {
  CONSIDER_BUYING: "The setup is strong and evidence agrees across independent sources.",
  WAIT: "There's a real setup here, but evidence isn't strong enough yet for a stronger action.",
  HOLD: "The thesis remains intact and nothing here currently requires a change.",
  CONSIDER_ADDING: "The thesis is very strong and still improving.",
  CONSIDER_REDUCING: "Evidence is weakening for a position you hold.",
  CONSIDER_SELLING: "The thesis has broken down.",
  STAY_AWAY: "The evidence or fit here doesn't currently support involvement.",
  NO_ACTION_NEEDED: "Wavjor checked this recently. Nothing currently requires a change.",
};

/** Cash / Deployable Capital V1 Phase 14/19/28 — capital caution copy only ever applies to the two actions capital feasibility is actually about. A WAIT/HOLD/SELL/REDUCE decision never mentions capital (Phase 16/17). */
const CAPITAL_RELEVANT_ACTIONS: ReadonlySet<HumanAction> = new Set(["CONSIDER_BUYING", "CONSIDER_ADDING"]);

export function buildCautionReasons(
  action: HumanAction,
  thesis: HumanActionThesisContext,
  personal: HumanActionPersonalContext,
  position: PositionContext | null,
): ActionReason[] {
  const cautions: ActionReason[] = [];

  if (CAPITAL_RELEVANT_ACTIONS.has(action)) {
    const capital = personal.deployableCapitalContext;
    if (personal.hasDeployableCapital === null) {
      cautions.push({
        category: "CAPITAL_CONSTRAINT",
        text: "Wavjor hasn't confirmed how much capital you currently want to deploy.",
      });
    } else if (capital?.status === "STALE") {
      cautions.push({
        category: "CAPITAL_CONSTRAINT",
        text: "Your available-capital figure hasn't been updated recently — confirm it's still accurate.",
      });
    }
  }

  if (position && position.unrealizedPLPercent === null) {
    cautions.push({
      category: "COST_BASIS_UNKNOWN",
      text: "Your average cost is unknown, so gain/loss protection could not be evaluated.",
    });
  }
  if (personal.personalRelevance?.riskAlignment === "UNKNOWN") {
    // Production Semantic + Risk-Fit Cleanup V1 — precise copy reflecting
    // the ACTUAL missing input, never a blanket line that reads as "your
    // profile is incomplete" (`reasonCodes` already distinguishes exactly
    // why this is unknown — `personal-relevance/classifier.ts`'s own
    // vocabulary, read here rather than re-derived). Most real "unknown"
    // cases are asset-side (a symbol Wavjor hasn't classified a risk
    // category for yet), never the user's own — a completed profile does
    // not make this caution disappear if the asset side is what's missing.
    const reasonCodes = personal.personalRelevance.reasonCodes;
    const text = reasonCodes.includes("risk:tier-unknown")
      ? "Wavjor hasn't classified this asset's risk category yet, so it can't be compared against your risk profile."
      : "There isn't enough asset detail yet to assess how this fits your risk profile.";
    cautions.push({ category: "RISK_MISMATCH", text });
  }
  if (thesis.health.contradiction.severity === "MINOR" || thesis.health.contradiction.severity === "MODERATE") {
    cautions.push({
      category: "LOW_EVIDENCE_COVERAGE",
      text: "Some evidence points the other way, though not strongly enough to change this on its own.",
    });
  }
  if (personal.decisionProfile?.profileConfidence === "LOW") {
    cautions.push({
      category: "PROFILE_INCOMPLETE",
      text: "Your investment profile has some unresolved signals — this guidance may sharpen as it fills in.",
    });
  }

  return cautions;
}

const WATCH_NEXT: Partial<Record<HumanAction, string[]>> = {
  WAIT: ["Whether independent evidence keeps confirming this move", "Whether the thesis reaches Confirmed"],
  HOLD: ["Thesis health and trend", "Whether contradicting evidence appears"],
  CONSIDER_ADDING: ["Whether the improving trend holds after you act"],
  CONSIDER_BUYING: ["Thesis health and trend after you decide"],
  CONSIDER_REDUCING: ["Whether thesis health stabilizes or keeps deteriorating"],
  CONSIDER_SELLING: ["Whether a genuine reversal in the evidence appears"],
};

export function buildWatchNext(action: HumanAction): string[] {
  return WATCH_NEXT[action] ?? [];
}

const WHAT_WOULD_CHANGE: Partial<Record<HumanAction, string[]>> = {
  WAIT: ["Stronger, broader evidence agreement reaching Confirmed could support Consider Buying."],
  HOLD: [
    "Material thesis deterioration could lead to Consider Reducing.",
    "Very strong, improving evidence with room in your position could support Consider Adding.",
  ],
  CONSIDER_REDUCING: [
    "Thesis health recovering and trend stabilizing could support returning to Hold.",
    "Further deterioration or a critical contradiction could lead to Consider Selling.",
  ],
  CONSIDER_SELLING: ["A confirmed reversal with strong new supportive evidence would be needed to reconsider."],
  CONSIDER_BUYING: ["Material deterioration in the evidence would change this back to Wait."],
  CONSIDER_ADDING: ["Deterioration in thesis health would change this back to Hold."],
  STAY_AWAY: ["A meaningfully improved risk fit or stronger, cleaner evidence would be needed to reconsider."],
  NO_ACTION_NEEDED: ["A new, real evidence signal would be needed before Wavjor suggests anything."],
};

export function buildWhatWouldChangeDecision(action: HumanAction): string[] {
  return WHAT_WOULD_CHANGE[action] ?? [];
}

export function primaryReasonText(action: HumanAction, policyReasons: ActionReason[]): string {
  return policyReasons[0]?.text ?? FALLBACK_REASON_TEXT[action];
}
