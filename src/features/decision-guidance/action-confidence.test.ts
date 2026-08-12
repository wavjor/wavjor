import { describe, expect, it } from "vitest";
import { computeActionConfidence } from "@/features/decision-guidance/action-confidence";
import {
  buildPersonalRelevanceAssessment,
  buildSetupQualityAssessment,
} from "@/features/decision-guidance/test-fixtures";

describe("decision-guidance/action-confidence — computeActionConfidence", () => {
  it("1. a strong setup, directly held, aligned on risk and horizon, scores HIGH", () => {
    const result = computeActionConfidence(
      buildSetupQualityAssessment({ score: 90, band: "EXCEPTIONAL" }),
      buildPersonalRelevanceAssessment(),
    );
    expect(result.band).toBe("HIGH");
  });

  it("2. a hard-gated Setup Quality forces LOW confidence regardless of relevance", () => {
    const result = computeActionConfidence(
      buildSetupQualityAssessment({ score: 0, band: "IGNORE", hardGateApplied: true }),
      buildPersonalRelevanceAssessment({ relevanceClass: "DIRECTLY_AFFECTS_YOU" }),
    );
    expect(result.band).toBe("LOW");
    expect(result.score).toBe(0);
  });

  it("3. Scenario E — a NOT_ALIGNED_WITH_YOUR_RISK_PROFILE opportunity has lower confidence than the same setup ALIGNED, but the setup remains visible/scored (never zeroed to hidden)", () => {
    const setupQuality = buildSetupQualityAssessment({ score: 80, band: "EXCEPTIONAL" });
    const aligned = computeActionConfidence(
      setupQuality,
      buildPersonalRelevanceAssessment({
        relevanceClass: "BROADER_OPPORTUNITY",
        isHeld: false,
        riskAlignment: "ALIGNED",
      }),
    );
    const misaligned = computeActionConfidence(
      setupQuality,
      buildPersonalRelevanceAssessment({
        relevanceClass: "BROADER_OPPORTUNITY",
        isHeld: false,
        riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
      }),
    );
    expect(misaligned.score).toBeLessThan(aligned.score);
    expect(misaligned.score).toBeGreaterThan(0);
  });

  it("4. a MARKET_WIDE, non-personal situation still scores from Setup Quality alone, never LOW purely from lack of personal tie", () => {
    const result = computeActionConfidence(
      buildSetupQualityAssessment({ score: 80, band: "EXCEPTIONAL" }),
      buildPersonalRelevanceAssessment({
        relevanceClass: "MARKET_WIDE",
        isHeld: false,
        isWatchlisted: false,
      }),
    );
    expect(result.score).toBeGreaterThan(0);
  });

  it("5. absent Personal Relevance layer degrades to Setup-Quality-only confidence rather than throwing", () => {
    const result = computeActionConfidence(buildSetupQualityAssessment({ score: 80 }), null);
    expect(result.score).toBe(48); // 80 * 0.6
    expect(result.reasonCodes).toContain("action-confidence:no-personal-relevance-layer");
  });

  it("6. determinism — identical input produces an identical assessment", () => {
    const setupQuality = buildSetupQualityAssessment();
    const relevance = buildPersonalRelevanceAssessment();
    expect(computeActionConfidence(setupQuality, relevance)).toEqual(
      computeActionConfidence(setupQuality, relevance),
    );
  });
});
