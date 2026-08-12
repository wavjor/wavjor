import { describe, expect, it } from "vitest";
import { assessDecisionGuidance } from "@/features/decision-guidance/classifier";
import { buildDecisionGuidanceInput } from "@/features/decision-guidance/test-fixtures";

describe("decision-guidance/classifier — assessDecisionGuidance", () => {
  it("composes setup quality, action confidence, action, strong-action eligibility, and position sizing consistently", () => {
    const result = assessDecisionGuidance(buildDecisionGuidanceInput());
    expect(result.setupQuality.band).toBe("EXCEPTIONAL");
    expect(result.actionConfidence.band).toBe("HIGH");
    expect(result.action).toBe("MONITOR"); // held, stable, no risk issue
    expect(result.strongActionEligibility).toBe("BLOCKED_POLICY");
    expect(result.positionSizing.status).toBe("AVAILABLE");
  });

  it("never emits a BUY/SELL-shaped action string", () => {
    const result = assessDecisionGuidance(buildDecisionGuidanceInput());
    const forbidden = ["BUY", "SELL", "STRONG_BUY", "STRONG_SELL", "ADD", "REDUCE"];
    expect(forbidden).not.toContain(result.action);
  });

  it("determinism — identical input produces an identical assessment", () => {
    const input = buildDecisionGuidanceInput();
    expect(assessDecisionGuidance(input)).toEqual(assessDecisionGuidance(input));
  });
});
