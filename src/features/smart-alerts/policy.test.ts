import { describe, expect, it } from "vitest";
import {
  classifyPersonalImpact,
  classifySmartAlertCategory,
  classifySmartAlertSeverity,
  classifySmartAlertTone,
  isThesisWarningWorthy,
} from "@/features/smart-alerts/policy";
import { buildSnapshotFixture, buildTransitionFixture } from "@/features/smart-alerts/test-fixtures";

describe("classifySmartAlertSeverity", () => {
  it("criticalOverride always wins, regardless of the action pair", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING", criticalOverride: true });
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 10 })).toBe("CRITICAL");
  });

  it("HOLD -> CONSIDER_REDUCING is HIGH", () => {
    const transition = buildTransitionFixture({ from: "HOLD", to: "CONSIDER_REDUCING" });
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 60 })).toBe("HIGH");
  });

  it("CONSIDER_REDUCING -> CONSIDER_SELLING is HIGH without criticalOverride", () => {
    const transition = buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "CONSIDER_SELLING", criticalOverride: false });
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 60 })).toBe("HIGH");
  });

  it("CONSIDER_REDUCING -> HOLD (recovery) is MEDIUM", () => {
    const transition = buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "HOLD" });
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 60 })).toBe("MEDIUM");
  });

  it("CONSIDER_BUYING -> WAIT is MEDIUM", () => {
    const transition = buildTransitionFixture({ from: "CONSIDER_BUYING", to: "WAIT" });
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 60 })).toBe("MEDIUM");
  });

  it("WAIT -> CONSIDER_BUYING is MEDIUM below the strong-opportunity confidence floor, HIGH at/above it", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" });
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 79 })).toBe("MEDIUM");
    expect(classifySmartAlertSeverity({ transition, currentConfidenceScore: 80 })).toBe("HIGH");
  });
});

describe("classifySmartAlertCategory", () => {
  it("recovery always maps to POSITION_RECOVERY even into a reduce/sell-adjacent action", () => {
    const transition = buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "HOLD", recovery: true });
    expect(classifySmartAlertCategory(transition)).toBe("POSITION_RECOVERY");
  });

  it("any transition into CONSIDER_SELLING/CONSIDER_REDUCING is POSITION_RISK", () => {
    expect(classifySmartAlertCategory(buildTransitionFixture({ from: "HOLD", to: "CONSIDER_REDUCING" }))).toBe("POSITION_RISK");
    expect(classifySmartAlertCategory(buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "CONSIDER_SELLING" }))).toBe("POSITION_RISK");
  });

  it("WAIT -> CONSIDER_BUYING is NEW_OPPORTUNITY; CONSIDER_BUYING -> WAIT is OPPORTUNITY_WEAKENED", () => {
    expect(classifySmartAlertCategory(buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" }))).toBe("NEW_OPPORTUNITY");
    expect(classifySmartAlertCategory(buildTransitionFixture({ from: "CONSIDER_BUYING", to: "WAIT" }))).toBe("OPPORTUNITY_WEAKENED");
  });
});

describe("classifySmartAlertTone", () => {
  it("WAIT -> CONSIDER_BUYING is POSITIVE; HOLD -> CONSIDER_REDUCING is CAUTION; -> CONSIDER_SELLING is RISK", () => {
    expect(classifySmartAlertTone(buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" }))).toBe("POSITIVE");
    expect(classifySmartAlertTone(buildTransitionFixture({ from: "HOLD", to: "CONSIDER_REDUCING" }))).toBe("CAUTION");
    expect(classifySmartAlertTone(buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "CONSIDER_SELLING" }))).toBe("RISK");
  });

  it("a recovery is POSITIVE even though the underlying action is neutral (HOLD)", () => {
    expect(classifySmartAlertTone(buildTransitionFixture({ from: "CONSIDER_REDUCING", to: "HOLD", recovery: true }))).toBe("POSITIVE");
  });

  it("severity and tone are independent fields — a HIGH alert can be POSITIVE", () => {
    const transition = buildTransitionFixture({ from: "WAIT", to: "CONSIDER_BUYING" });
    const severity = classifySmartAlertSeverity({ transition, currentConfidenceScore: 90 });
    const tone = classifySmartAlertTone(transition);
    expect(severity).toBe("HIGH");
    expect(tone).toBe("POSITIVE");
  });
});

describe("classifyPersonalImpact", () => {
  it("unowned is always LOW impact", () => {
    expect(classifyPersonalImpact({ owned: false, positionWeightPercent: 40 })).toBe("LOW");
  });
  it("owned + material portfolio weight is HIGH", () => {
    expect(classifyPersonalImpact({ owned: true, positionWeightPercent: 20 })).toBe("HIGH");
  });
  it("owned + small weight is MEDIUM", () => {
    expect(classifyPersonalImpact({ owned: true, positionWeightPercent: 3 })).toBe("MEDIUM");
  });
});

describe("isThesisWarningWorthy (Phase 13/50 fixture H)", () => {
  it("owned + action unchanged + meaningful deterioration -> worthy", () => {
    const previous = buildSnapshotFixture({ action: "HOLD", thesisHealthScore: 80, thesisHealthTrend: "STABLE" });
    const current = buildSnapshotFixture({ action: "HOLD", thesisHealthScore: 65, thesisHealthTrend: "DETERIORATING" });
    expect(isThesisWarningWorthy({ owned: true, previous, current })).toBe(true);
  });

  it("unowned never qualifies", () => {
    const previous = buildSnapshotFixture({ action: "WAIT", thesisHealthScore: 80, thesisHealthTrend: "STABLE" });
    const current = buildSnapshotFixture({ action: "WAIT", thesisHealthScore: 60, thesisHealthTrend: "DETERIORATING" });
    expect(isThesisWarningWorthy({ owned: false, previous, current })).toBe(false);
  });

  it("action change disqualifies — that case belongs to the transition path instead", () => {
    const previous = buildSnapshotFixture({ action: "HOLD" });
    const current = buildSnapshotFixture({ action: "CONSIDER_REDUCING" });
    expect(isThesisWarningWorthy({ owned: true, previous, current })).toBe(false);
  });

  it("a small score wobble never qualifies (conservative threshold)", () => {
    const previous = buildSnapshotFixture({ action: "HOLD", thesisHealthScore: 80, thesisHealthTrend: "STABLE" });
    const current = buildSnapshotFixture({ action: "HOLD", thesisHealthScore: 76, thesisHealthTrend: "DETERIORATING" });
    expect(isThesisWarningWorthy({ owned: true, previous, current })).toBe(false);
  });
});
