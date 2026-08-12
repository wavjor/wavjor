import { describe, expect, it } from "vitest";
import {
  resolveDecisionGuidanceAction,
  resolvePositionSizing,
  resolveStrongActionEligibility,
} from "@/features/decision-guidance/decision";
import {
  buildPersonalRelevanceAssessment,
  buildSetupQualityAssessment,
} from "@/features/decision-guidance/test-fixtures";

describe("decision-guidance/decision — resolveDecisionGuidanceAction", () => {
  it("1. Scenario B — a held position at a dangerous portfolio weight is REVIEW_RISK even with an exceptional bullish setup", () => {
    const { action, reasonCodes } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 95, band: "EXCEPTIONAL" }),
      buildPersonalRelevanceAssessment({
        isHeld: true,
        portfolioWeightPercent: 40,
        riskAlignment: "ALIGNED",
      }),
    );
    expect(action).toBe("REVIEW_RISK");
    expect(reasonCodes).toContain("decision:concentration-risk");
  });

  it("2. a held position whose risk profile is misaligned is REVIEW_RISK", () => {
    const { action } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment(),
      buildPersonalRelevanceAssessment({
        isHeld: true,
        portfolioWeightPercent: 5,
        riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
      }),
    );
    expect(action).toBe("REVIEW_RISK");
  });

  it("3. a held position with a weakening setup (no concentration/risk issue) is REVIEW_POSITION", () => {
    const { action } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 15, band: "WATCHING" }),
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 8 }),
    );
    expect(action).toBe("REVIEW_POSITION");
  });

  it("4. a held, stable, high-quality position with no risk issue is MONITOR — never a fabricated BUY/ADD", () => {
    const { action } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 80, band: "EXCEPTIONAL" }),
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 8 }),
    );
    expect(action).toBe("MONITOR");
  });

  it("5. Scenario A — a genuine, non-held, high-quality broader opportunity is INVESTIGATE", () => {
    const { action } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 80, band: "EXCEPTIONAL" }),
      buildPersonalRelevanceAssessment({
        relevanceClass: "BROADER_OPPORTUNITY",
        isHeld: false,
        isWatchlisted: false,
        portfolioWeightPercent: 0,
      }),
    );
    expect(action).toBe("INVESTIGATE");
  });

  it("6. a non-held, early setup is WAIT_FOR_CONFIRMATION", () => {
    const { action } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 35, band: "EARLY_SETUP" }),
      buildPersonalRelevanceAssessment({ isHeld: false, portfolioWeightPercent: 0 }),
    );
    expect(action).toBe("WAIT_FOR_CONFIRMATION");
  });

  it("7. a hard-gated (no trustworthy evidence) situation is NO_ACTION when not held, MONITOR when held", () => {
    const notHeld = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 0, band: "IGNORE", hardGateApplied: true }),
      buildPersonalRelevanceAssessment({ isHeld: false, portfolioWeightPercent: 0 }),
    );
    expect(notHeld.action).toBe("NO_ACTION");

    const held = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 0, band: "IGNORE", hardGateApplied: true }),
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 5 }),
    );
    expect(held.action).toBe("MONITOR");
  });

  it("8. a non-held MARKET_WIDE, non-qualifying situation is NO_ACTION", () => {
    const { action } = resolveDecisionGuidanceAction(
      buildSetupQualityAssessment({ score: 10, band: "WATCHING" }),
      buildPersonalRelevanceAssessment({
        relevanceClass: "MARKET_WIDE",
        isHeld: false,
        isWatchlisted: false,
        portfolioWeightPercent: 0,
      }),
    );
    expect(action).toBe("NO_ACTION");
  });
});

describe("decision-guidance/decision — resolveStrongActionEligibility", () => {
  it("1. never resolves ELIGIBLE in this phase, even for a strong, aligned, non-held opportunity", () => {
    const result = resolveStrongActionEligibility(
      buildSetupQualityAssessment({ score: 90, band: "EXCEPTIONAL" }),
      buildPersonalRelevanceAssessment({
        isHeld: false,
        portfolioWeightPercent: 0,
        riskAlignment: "ALIGNED",
      }),
    );
    expect(result).toBe("BLOCKED_POLICY");
  });

  it("2. insufficient evidence takes precedence over every other blocker", () => {
    const result = resolveStrongActionEligibility(
      buildSetupQualityAssessment({ score: 0, band: "IGNORE", hardGateApplied: true }),
      buildPersonalRelevanceAssessment({ riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" }),
    );
    expect(result).toBe("BLOCKED_INSUFFICIENT_EVIDENCE");
  });

  it("3. concentration risk on a held position blocks on risk", () => {
    const result = resolveStrongActionEligibility(
      buildSetupQualityAssessment(),
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 40 }),
    );
    expect(result).toBe("BLOCKED_RISK");
  });

  it("4. an unassessable asset (no Personal Relevance layer) blocks on coverage", () => {
    const result = resolveStrongActionEligibility(buildSetupQualityAssessment(), null);
    expect(result).toBe("BLOCKED_COVERAGE");
  });
});

describe("decision-guidance/decision — resolvePositionSizing", () => {
  it("1. returns a deterministic ceiling + headroom when every input is available", () => {
    const result = resolvePositionSizing(
      buildSetupQualityAssessment(),
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 5 }),
      "BALANCED",
    );
    expect(result.status).toBe("AVAILABLE");
    if (result.status === "AVAILABLE") {
      expect(result.maxWeightPercent).toBe(15);
      expect(result.currentWeightPercent).toBe(5);
      expect(result.headroomPercent).toBe(10);
    }
  });

  it("2. headroom never goes negative when already over the ceiling", () => {
    const result = resolvePositionSizing(
      buildSetupQualityAssessment(),
      buildPersonalRelevanceAssessment({ isHeld: true, portfolioWeightPercent: 40 }),
      "CONSERVATIVE",
    );
    expect(result.status).toBe("AVAILABLE");
    if (result.status === "AVAILABLE") expect(result.headroomPercent).toBe(0);
  });

  it("3. POSITION_SIZE_UNAVAILABLE when the setup fails the hard gate", () => {
    const result = resolvePositionSizing(
      buildSetupQualityAssessment({ score: 0, band: "IGNORE", hardGateApplied: true }),
      buildPersonalRelevanceAssessment(),
      "BALANCED",
    );
    expect(result.status).toBe("POSITION_SIZE_UNAVAILABLE");
  });

  it("4. POSITION_SIZE_UNAVAILABLE for a MARKET_WIDE situation with no single asset", () => {
    const result = resolvePositionSizing(
      buildSetupQualityAssessment(),
      buildPersonalRelevanceAssessment({ relevanceClass: "MARKET_WIDE" }),
      "BALANCED",
    );
    expect(result.status).toBe("POSITION_SIZE_UNAVAILABLE");
  });

  it("5. POSITION_SIZE_UNAVAILABLE when no Personal Relevance layer ran at all", () => {
    const result = resolvePositionSizing(buildSetupQualityAssessment(), null, "BALANCED");
    expect(result.status).toBe("POSITION_SIZE_UNAVAILABLE");
  });
});
