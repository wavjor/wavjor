import { describe, expect, it } from "vitest";
import { rankEvidence } from "@/features/research-engine/ranking";
import { buildResearchPlan } from "@/features/research-engine/planner";
import {
  buildEvidenceItem,
  buildResearchRequest,
  buildSourceQualityAssessment,
} from "@/features/research-engine/test-fixtures";

const plan = buildResearchPlan(
  buildResearchRequest({
    targetEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    missingEvidenceTypes: ["news"],
  }),
);

describe("rankEvidence", () => {
  it("returns [] for [] without throwing", () => {
    expect(rankEvidence([], plan, [])).toEqual([]);
  });

  it("assigns 1-based ranks in descending score order", () => {
    const items = [
      buildEvidenceItem({ evidenceId: "low" }),
      buildEvidenceItem({ evidenceId: "high" }),
    ];
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "low", compositeScore: 20 }),
      buildSourceQualityAssessment({ evidenceId: "high", compositeScore: 95 }),
    ];
    const ranked = rankEvidence(items, plan, assessments);
    expect(ranked[0].evidenceId).toBe("high");
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].evidenceId).toBe("low");
    expect(ranked[1].rank).toBe(2);
  });

  it("ranks an item whose entity matches the plan's target entities higher than one that doesn't", () => {
    const matching = buildEvidenceItem({
      evidenceId: "matching",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const nonMatching = buildEvidenceItem({
      evidenceId: "non-matching",
      entityRefs: [{ type: "holding", symbol: "AAPL", label: "AAPL" }],
    });
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "matching" }),
      buildSourceQualityAssessment({ evidenceId: "non-matching" }),
    ];
    const ranked = rankEvidence([matching, nonMatching], plan, assessments);
    const matchingRank = ranked.find((r) => r.evidenceId === "matching")!.rank;
    const nonMatchingRank = ranked.find((r) => r.evidenceId === "non-matching")!.rank;
    expect(matchingRank).toBeLessThan(nonMatchingRank);
  });

  it("ranks an item whose evidenceType covers a required gap higher than one that doesn't", () => {
    const covering = buildEvidenceItem({ evidenceId: "covering", evidenceType: "news" });
    const other = buildEvidenceItem({ evidenceId: "other", evidenceType: "other" });
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "covering" }),
      buildSourceQualityAssessment({ evidenceId: "other" }),
    ];
    const ranked = rankEvidence([covering, other], plan, assessments);
    expect(ranked[0].evidenceId).toBe("covering");
  });

  it("ranks higher-quality evidence above lower-quality evidence, all else equal", () => {
    const items = [buildEvidenceItem({ evidenceId: "a" }), buildEvidenceItem({ evidenceId: "b" })];
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "a", compositeScore: 90 }),
      buildSourceQualityAssessment({ evidenceId: "b", compositeScore: 30 }),
    ];
    const ranked = rankEvidence(items, plan, assessments);
    expect(ranked[0].evidenceId).toBe("a");
  });

  it("ranks a family's canonical member above a non-canonical duplicate", () => {
    const canonical = buildEvidenceItem({ evidenceId: "canonical" });
    const duplicate = buildEvidenceItem({ evidenceId: "duplicate" });
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "canonical" }),
      buildSourceQualityAssessment({ evidenceId: "duplicate" }),
    ];
    const families = [
      {
        familyId: "family:canonical",
        canonicalEvidenceId: "canonical",
        memberEvidenceIds: ["canonical", "duplicate"],
        reason: "identical-fingerprint" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    const ranked = rankEvidence([canonical, duplicate], plan, assessments, families);
    expect(ranked[0].evidenceId).toBe("canonical");
  });

  it("falls back to a neutral quality score (50) for an item with no matching assessment", () => {
    const item = buildEvidenceItem({ evidenceId: "unassessed" });
    const ranked = rankEvidence([item], plan, []);
    expect(ranked[0].factors.quality).toBe(50);
  });

  it("breaks a genuine score tie deterministically by evidenceId", () => {
    const items = [buildEvidenceItem({ evidenceId: "z" }), buildEvidenceItem({ evidenceId: "a" })];
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "z" }),
      buildSourceQualityAssessment({ evidenceId: "a" }),
    ];
    const ranked = rankEvidence(items, plan, assessments);
    expect(ranked[0].evidenceId).toBe("a");
    expect(ranked[1].evidenceId).toBe("z");
  });

  it("never derives a factor from source popularity/traffic — only the declared factor set exists", () => {
    const [entry] = rankEvidence([buildEvidenceItem()], plan, []);
    expect(Object.keys(entry.factors).sort()).toEqual(
      ["corroboration", "directness", "freshness", "independence", "quality", "relevance"].sort(),
    );
  });

  it("is deterministic — the same input always produces the same ranking", () => {
    const items = [buildEvidenceItem({ evidenceId: "a" }), buildEvidenceItem({ evidenceId: "b" })];
    const assessments = [
      buildSourceQualityAssessment({ evidenceId: "a" }),
      buildSourceQualityAssessment({ evidenceId: "b" }),
    ];
    const first = rankEvidence(items, plan, assessments);
    const second = rankEvidence(items, plan, assessments);
    expect(first).toEqual(second);
  });
});
