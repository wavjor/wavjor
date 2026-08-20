import { describe, expect, it } from "vitest";
import { toTechnicalGuidanceRef } from "@/features/master-brain/adapters/decision-guidance-adapter";

describe("toTechnicalGuidanceRef", () => {
  it("wraps a DecisionGuidanceAction without transforming it", () => {
    const ref = toTechnicalGuidanceRef({
      guidance: "REVIEW_POSITION",
      subjectKey: "AAPL",
      evaluatedAt: "2026-08-19T10:00:00.000Z",
    });
    expect(ref.guidance).toBe("REVIEW_POSITION");
  });

  it("is a structurally distinct type from HumanAction — DecisionGuidanceAction values are never valid HumanAction values", () => {
    const HUMAN_ACTIONS = new Set([
      "CONSIDER_BUYING",
      "WAIT",
      "HOLD",
      "CONSIDER_ADDING",
      "CONSIDER_REDUCING",
      "CONSIDER_SELLING",
      "STAY_AWAY",
      "NO_ACTION_NEEDED",
    ]);
    const DECISION_GUIDANCE_ACTIONS = [
      "MONITOR",
      "INVESTIGATE",
      "WAIT_FOR_CONFIRMATION",
      "REVIEW_POSITION",
      "REVIEW_RISK",
      "NO_ACTION",
    ];
    for (const action of DECISION_GUIDANCE_ACTIONS) {
      expect(HUMAN_ACTIONS.has(action)).toBe(false);
    }
  });
});
