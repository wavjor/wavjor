import { describe, expect, it } from "vitest";
import { computeGlobalRanking, computePersonalRanking } from "@/features/discovery-feed/ranking";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";
import {
  buildDecisionGuidanceAssessment,
  buildPersonalRelevanceAssessmentForRecord,
} from "@/features/discovery-feed/test-fixtures";

describe("discovery-feed/ranking — computeGlobalRanking", () => {
  it("1. ranks strictly by setupQuality.score descending, highest first", () => {
    const strong = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 90 }),
    });
    const weak = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 40 }),
    });
    const [first, second] = computeGlobalRanking([weak, strong]);
    // Order in the returned array mirrors input order — check ranks instead.
    const byId = new Map([first, second].map((entry) => [entry.radarSituationId, entry]));
    expect(byId.get("radar:asset:AAA")?.globalRank).toBe(1);
    expect(byId.get("radar:asset:BBB")?.globalRank).toBe(2);
  });

  it("2. NEVER varies by personalRelevance/actionConfidence — identical setupQuality scores rank identically regardless of personal data", () => {
    const a = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 70,
        actionConfidenceScore: 10,
      }),
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "MARKET_WIDE",
      }),
    });
    const b = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 70,
        actionConfidenceScore: 95,
      }),
      personalRelevance: buildPersonalRelevanceAssessmentForRecord({
        relevanceClass: "DIRECTLY_AFFECTS_YOU",
      }),
    });
    const ranks = computeGlobalRanking([a, b]);
    const rankA = ranks.find((r) => r.radarSituationId === "radar:asset:AAA")!;
    const rankB = ranks.find((r) => r.radarSituationId === "radar:asset:BBB")!;
    // Same score -> tie broken only by id, never by the (very different) personal data.
    expect(rankA.globalRank).toBe(1);
    expect(rankB.globalRank).toBe(2);
  });

  it("3. a record with no Decision Guidance layer gets globalRank: null, not a fabricated rank", () => {
    const record = buildRadarSituationRecordFixture({ decisionGuidance: undefined });
    const [result] = computeGlobalRanking([record]);
    expect(result.globalRank).toBeNull();
    expect(result.globalScore).toBeNull();
  });

  it("4. determinism — identical input produces identical ranks", () => {
    const records = [
      buildRadarSituationRecordFixture({
        radarSituationId: "radar:asset:AAA",
        decisionGuidance: buildDecisionGuidanceAssessment({ setupQualityScore: 55 }),
      }),
    ];
    expect(computeGlobalRanking(records)).toEqual(computeGlobalRanking(records));
  });
});

describe("discovery-feed/ranking — computePersonalRanking", () => {
  it("1. ranks by actionConfidence.score, which can disagree with the global order", () => {
    const a = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:AAA",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 90,
        actionConfidenceScore: 20,
      }),
    });
    const b = buildRadarSituationRecordFixture({
      radarSituationId: "radar:asset:BBB",
      decisionGuidance: buildDecisionGuidanceAssessment({
        setupQualityScore: 40,
        actionConfidenceScore: 80,
      }),
    });
    const ranks = computePersonalRanking([a, b]);
    const rankA = ranks.find((r) => r.radarSituationId === "radar:asset:AAA")!;
    const rankB = ranks.find((r) => r.radarSituationId === "radar:asset:BBB")!;
    expect(rankB.personalRank).toBe(1); // lower setup quality, but higher action confidence
    expect(rankA.personalRank).toBe(2);
  });
});
