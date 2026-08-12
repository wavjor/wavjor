import { describe, expect, it } from "vitest";
import { applyDecisionGuidance } from "@/features/decision-guidance/builder";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";

/**
 * Market Intelligence V2 Phase 6 — `applyDecisionGuidance()` integration
 * tests. Exercises the ONE additive pass `radar-engine/service.ts` runs
 * over already-decided `RadarSituationRecord`s, same layering discipline as
 * `personal-relevance/builder.test.ts`.
 */

describe("decision-guidance/builder — applyDecisionGuidance", () => {
  it("attaches a decisionGuidance assessment to every record", () => {
    const record = buildRadarSituationRecordFixture();
    const [result] = applyDecisionGuidance([record], "BALANCED");
    expect(result.decisionGuidance).not.toBeNull();
    expect(result.decisionGuidance?.setupQuality).toBeDefined();
  });

  it("reads this run's own personalRelevance (called AFTER Personal Relevance)", () => {
    const record = buildRadarSituationRecordFixture({
      isSimulated: false,
      personalRelevance: {
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
        isHeld: true,
        isWatchlisted: false,
        portfolioWeightPercent: 45,
        riskAlignment: "ALIGNED",
        horizonAlignment: "ALIGNED",
        reasonCodes: ["fixture"],
      },
    });
    const [result] = applyDecisionGuidance([record], "BALANCED");
    expect(result.decisionGuidance?.action).toBe("REVIEW_RISK");
  });

  it("degrades to a null-personalRelevance-shaped assessment when the Personal Relevance layer never ran", () => {
    const record = buildRadarSituationRecordFixture({ personalRelevance: undefined });
    const [result] = applyDecisionGuidance([record], "BALANCED");
    expect(result.decisionGuidance?.positionSizing.status).toBe("POSITION_SIZE_UNAVAILABLE");
  });

  it("does not mutate the input records in place", () => {
    const record = buildRadarSituationRecordFixture();
    const recordBefore = { ...record };
    applyDecisionGuidance([record], "BALANCED");
    expect(record).toEqual(recordBefore);
  });

  it("leaves every other field on the record byte-identical", () => {
    const record = buildRadarSituationRecordFixture();
    const [result] = applyDecisionGuidance([record], "BALANCED");
    const { decisionGuidance: _omit, ...resultWithoutGuidance } = result;
    expect(resultWithoutGuidance).toEqual(record);
  });
});
