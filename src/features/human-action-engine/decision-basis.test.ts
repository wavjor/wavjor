import { describe, expect, it } from "vitest";
import { classifyDecisionBasis, DECISION_BASIS_LABEL } from "@/features/human-action-engine/decision-basis";
import type { ActionReason, ActionReasonCategory } from "@/features/human-action-engine/types";
import { HUMAN_ACTIONS } from "@/features/human-action-engine/types";

function reason(category: ActionReasonCategory, text = "fixture"): ActionReason {
  return { category, text };
}

describe("classifyDecisionBasis", () => {
  it("single market-thesis reason -> MARKET_THESIS", () => {
    expect(classifyDecisionBasis([reason("THESIS_DETERIORATING")])).toBe("MARKET_THESIS");
    expect(classifyDecisionBasis([reason("THESIS_STRONG"), reason("HIGH_AGREEMENT")])).toBe("MARKET_THESIS");
  });

  it("single personal-risk-fit reason -> PERSONAL_RISK_FIT", () => {
    expect(classifyDecisionBasis([reason("RISK_MISMATCH")])).toBe("PERSONAL_RISK_FIT");
    expect(classifyDecisionBasis([reason("ASSET_EXCLUDED")])).toBe("PERSONAL_RISK_FIT");
  });

  it("single position-risk reason -> POSITION_RISK", () => {
    expect(classifyDecisionBasis([reason("PROFIT_PROTECTION")])).toBe("POSITION_RISK");
    expect(classifyDecisionBasis([reason("LOSS_TOLERANCE")])).toBe("POSITION_RISK");
  });

  it("single concentration reason -> CONCENTRATION", () => {
    expect(classifyDecisionBasis([reason("CONCENTRATION_HIGH")])).toBe("CONCENTRATION");
  });

  it("single capital reason -> CAPITAL", () => {
    expect(classifyDecisionBasis([reason("CAPITAL_CONSTRAINT")])).toBe("CAPITAL");
  });

  it("MIXED — a thesis reason plus a concentration reason spans two buckets", () => {
    expect(classifyDecisionBasis([reason("THESIS_DETERIORATING"), reason("CONCENTRATION_HIGH")])).toBe("MIXED");
  });

  it("repeated reasons within the SAME bucket never falsely produce MIXED", () => {
    expect(
      classifyDecisionBasis([reason("THESIS_STRONG"), reason("HIGH_AGREEMENT"), reason("THESIS_DETERIORATING")]),
    ).toBe("MARKET_THESIS");
  });

  it("empty input honestly defaults to MARKET_THESIS, never fabricates MIXED", () => {
    expect(classifyDecisionBasis([])).toBe("MARKET_THESIS");
  });

  it("every ActionReasonCategory has an explicit mapping (compile-time exhaustiveness) and never throws", () => {
    const categories: ActionReasonCategory[] = [
      "THESIS_STRONG",
      "THESIS_DETERIORATING",
      "CRITICAL_CONTRADICTION",
      "LOW_EVIDENCE_COVERAGE",
      "HIGH_AGREEMENT",
      "RISK_MISMATCH",
      "CONCENTRATION_HIGH",
      "PROFIT_PROTECTION",
      "LOSS_TOLERANCE",
      "PROFILE_INCOMPLETE",
      "COST_BASIS_UNKNOWN",
      "CAPITAL_CONSTRAINT",
      "WAITING_FOR_CONFIRMATION",
      "ASSET_EXCLUDED",
      "STABLE_NO_CHANGE",
    ];
    for (const category of categories) {
      expect(() => classifyDecisionBasis([reason(category)])).not.toThrow();
    }
  });

  it("DECISION_BASIS_LABEL covers every DecisionBasis value with a non-empty label", () => {
    for (const basis of ["MARKET_THESIS", "PERSONAL_RISK_FIT", "POSITION_RISK", "CONCENTRATION", "CAPITAL", "MIXED"] as const) {
      expect(DECISION_BASIS_LABEL[basis].length).toBeGreaterThan(0);
    }
  });

  it("labels never leak a raw HumanAction enum value", () => {
    for (const label of Object.values(DECISION_BASIS_LABEL)) {
      expect(HUMAN_ACTIONS).not.toContain(label);
    }
  });
});
