import { describe, expect, it } from "vitest";
import { buildConfidenceDisplay, buildHumanActionPresentation } from "@/features/human-action-engine/presentation";
import { buildHumanActionDecision } from "@/features/human-action-engine/builder";
import {
  buildDecisionProfile,
  buildHumanActionInput,
  buildPersonalContext,
  buildPositionContext,
  buildThesisContext,
  buildThesisHealth,
} from "@/features/human-action-engine/test-fixtures";
import { HUMAN_ACTIONS } from "@/features/human-action-engine/types";

describe("buildHumanActionPresentation", () => {
  it("never exposes the raw HumanAction enum in `label`", () => {
    for (const action of HUMAN_ACTIONS) {
      const decision = { ...buildHumanActionDecision(buildHumanActionInput()), action };
      const presentation = buildHumanActionPresentation(decision);
      expect(presentation.label).not.toBe(action);
      expect(HUMAN_ACTIONS).not.toContain(presentation.label);
    }
  });

  it("maps CONSIDER_BUYING/CONSIDER_ADDING to positive tone", () => {
    const buying = buildHumanActionDecision(buildHumanActionInput());
    expect(buildHumanActionPresentation(buying).tone).toBe("positive");
  });

  it("maps CONSIDER_SELLING to negative tone", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "INVALIDATING" }) }),
        position: { quantity: 1, averageCost: 1, costBasisEstimated: false, currentPrice: 1, positionValue: 1, portfolioWeightPercent: 5, unrealizedPLPercent: 1, unrealizedPLAbsolute: 1, holdingAgeDays: null },
      }),
    );
    expect(buildHumanActionPresentation(decision).tone).toBe("negative");
  });

  it("maps HOLD/NO_ACTION_NEEDED to neutral tone", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: { quantity: 1, averageCost: 1, costBasisEstimated: false, currentPrice: 1, positionValue: 1, portfolioWeightPercent: 5, unrealizedPLPercent: 1, unrealizedPLAbsolute: 1, holdingAgeDays: null },
      }),
    );
    expect(decision.action).toBe("HOLD");
    expect(buildHumanActionPresentation(decision).tone).toBe("neutral");
  });

  it("maps WAIT/STAY_AWAY to caution tone (design pass — visually distinct from HOLD's neutral slate)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({ personalContext: { personalRelevance: null, decisionProfile: null, hasDeployableCapital: null, assetExcluded: false } }),
    );
    // With no decision profile, an unowned strong setup falls back to WAIT.
    expect(decision.action).toBe("WAIT");
    expect(buildHumanActionPresentation(decision).tone).toBe("caution");
  });

  it("maps CONSIDER_REDUCING to negative tone (design pass — grouped visually with CONSIDER_SELLING, per spec)", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: buildPositionContext({ unrealizedPLPercent: 6, portfolioWeightPercent: 10 }),
        thesisContext: buildThesisContext({
          health: buildThesisHealth({ state: "FRAGILE", trend: "DETERIORATING", materiality: "MEANINGFUL" }),
        }),
        personalContext: buildPersonalContext({ decisionProfile: buildDecisionProfile({ profitProtectionStyle: "PROTECT_EARLY" }) }),
      }),
    );
    expect(decision.action).toBe("CONSIDER_REDUCING");
    expect(buildHumanActionPresentation(decision).tone).toBe("negative");
  });

  it("confidencePercent is the real underlying score, never a fixed per-band constant", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput());
    const presentation = buildHumanActionPresentation(decision);
    expect(presentation.confidencePercent).toBe(decision.confidenceScore);
    expect(presentation.confidencePercent).toBeGreaterThanOrEqual(0);
    expect(presentation.confidencePercent).toBeLessThanOrEqual(100);
  });

  it("ownershipContext reflects whether a position was supplied", () => {
    const unowned = buildHumanActionDecision(buildHumanActionInput({ position: null }));
    expect(buildHumanActionPresentation(unowned).ownershipContext).toBe("unowned");

    const owned = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        position: { quantity: 1, averageCost: 1, costBasisEstimated: false, currentPrice: 1, positionValue: 1, portfolioWeightPercent: 5, unrealizedPLPercent: 1, unrealizedPLAbsolute: 1, holdingAgeDays: null },
      }),
    );
    expect(buildHumanActionPresentation(owned).ownershipContext).toBe("owned");
  });

  it("supportingReasons/cautionReasons are plain strings, not ActionReason objects", () => {
    const decision = buildHumanActionDecision(buildHumanActionInput());
    const presentation = buildHumanActionPresentation(decision);
    for (const reason of [...presentation.supportingReasons, ...presentation.cautionReasons]) {
      expect(typeof reason).toBe("string");
    }
  });

  it("isCriticalOverride mirrors decision.criticalOverrideApplied", () => {
    const decision = buildHumanActionDecision(
      buildHumanActionInput({
        isHeld: true,
        thesisContext: buildThesisContext({ health: buildThesisHealth({ state: "INVALIDATING" }) }),
        position: { quantity: 1, averageCost: 1, costBasisEstimated: false, currentPrice: 1, positionValue: 1, portfolioWeightPercent: 5, unrealizedPLPercent: 1, unrealizedPLAbsolute: 1, holdingAgeDays: null },
      }),
    );
    expect(decision.criticalOverrideApplied).toBe(true);
    expect(buildHumanActionPresentation(decision).isCriticalOverride).toBe(true);
  });
});

describe("buildConfidenceDisplay — Production Decision Consistency Fix Phase 10/36", () => {
  it("B. a critical-override strong action with 0% score shows 'Critical override', never a bare misleading '0%'", () => {
    const display = buildConfidenceDisplay({
      confidenceLabel: "Low confidence",
      confidencePercent: 0,
      isCriticalOverride: true,
    });
    expect(display.text).toBe("Critical override");
    expect(display.text).not.toContain("0%");
    expect(display.isCriticalOverride).toBe(true);
  });

  it("a non-critical-override 0% score shows 'Confidence unavailable', never a bare '0%'", () => {
    const display = buildConfidenceDisplay({
      confidenceLabel: "Low confidence",
      confidencePercent: 0,
      isCriticalOverride: false,
    });
    expect(display.text).toBe("Confidence unavailable");
    expect(display.text).not.toContain("0%");
  });

  it("a normal positive score renders the real label and percent, unmodified", () => {
    const display = buildConfidenceDisplay({
      confidenceLabel: "Moderate confidence",
      confidencePercent: 63,
      isCriticalOverride: false,
    });
    expect(display.text).toBe("Moderate confidence · 63%");
  });

  it("never shows false precision — a critical override with a real positive score still shows the real number", () => {
    const display = buildConfidenceDisplay({
      confidenceLabel: "Low confidence",
      confidencePercent: 36,
      isCriticalOverride: true,
    });
    expect(display.text).toBe("Low confidence · 36%");
  });
});
