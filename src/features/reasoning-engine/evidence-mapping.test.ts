import { describe, expect, it } from "vitest";
import {
  buildEvidenceMappings,
  computeEvidenceCoverage,
  distinctFamilyCount,
  familyIdForEvidence,
} from "@/features/reasoning-engine/evidence-mapping";
import {
  buildEvidenceFamily,
  buildFamiliesForEvidence,
  buildRankedEvidenceItem,
  buildResearchHypothesis,
} from "@/features/reasoning-engine/test-fixtures";

describe("familyIdForEvidence", () => {
  it("finds the real family an evidence id belongs to", () => {
    const family = buildEvidenceFamily({
      familyId: "fam-1",
      memberEvidenceIds: ["e1", "e2"],
    });
    expect(familyIdForEvidence("e1", [family])).toBe("fam-1");
    expect(familyIdForEvidence("e2", [family])).toBe("fam-1");
  });

  it("returns null for an evidence id with no family record", () => {
    expect(familyIdForEvidence("e-untracked", [])).toBeNull();
  });
});

describe("distinctFamilyCount — duplicate-family reports count once", () => {
  it("counts ten copies of one wire story as exactly one family", () => {
    const memberIds = Array.from({ length: 10 }, (_, i) => `e${i}`);
    const family = buildEvidenceFamily({ familyId: "fam-1", memberEvidenceIds: memberIds });
    expect(distinctFamilyCount(memberIds, [family])).toBe(1);
  });

  it("counts two genuinely independent families as two", () => {
    const families = [
      buildEvidenceFamily({ familyId: "fam-1", memberEvidenceIds: ["e1"] }),
      buildEvidenceFamily({ familyId: "fam-2", memberEvidenceIds: ["e2"] }),
    ];
    expect(distinctFamilyCount(["e1", "e2"], families)).toBe(2);
  });

  it("treats an untracked evidence id as its own independent unit, never silently dropped", () => {
    expect(distinctFamilyCount(["e-untracked"], [])).toBe(1);
  });

  it("returns 0 for an empty evidence id list", () => {
    expect(distinctFamilyCount([], [])).toBe(0);
  });
});

describe("computeEvidenceCoverage", () => {
  it("is 0 when there is no real support, regardless of missing-evidence count", () => {
    const hypothesis = buildResearchHypothesis({
      supportingEvidenceIds: [],
      missingEvidenceTypes: ["news"],
    });
    expect(computeEvidenceCoverage(hypothesis, [])).toBe(0);
  });

  it("is 100 when support exists and nothing is missing", () => {
    const hypothesis = buildResearchHypothesis({
      supportingEvidenceIds: ["e1"],
      missingEvidenceTypes: [],
    });
    expect(computeEvidenceCoverage(hypothesis, buildFamiliesForEvidence(["e1"]))).toBe(100);
  });

  it("computes a fraction from family-deduplicated support against missing evidence types", () => {
    const hypothesis = buildResearchHypothesis({
      supportingEvidenceIds: ["e1"],
      missingEvidenceTypes: ["news", "macro", "earnings-event"],
    });
    // 1 supporting family / (1 + 3 missing) = 25%
    expect(computeEvidenceCoverage(hypothesis, buildFamiliesForEvidence(["e1"]))).toBe(25);
  });

  it("never inflates coverage from duplicate-family evidence — ten copies of one story score the same as one", () => {
    const singleFamily = buildFamiliesForEvidence(["e1"]);
    const tenMemberFamily = [
      buildEvidenceFamily({
        familyId: "fam-1",
        memberEvidenceIds: Array.from({ length: 10 }, (_, i) => `e${i}`),
      }),
    ];
    const single = buildResearchHypothesis({
      supportingEvidenceIds: ["e1"],
      missingEvidenceTypes: ["macro"],
    });
    const ten = buildResearchHypothesis({
      supportingEvidenceIds: Array.from({ length: 10 }, (_, i) => `e${i}`),
      missingEvidenceTypes: ["macro"],
    });
    expect(computeEvidenceCoverage(single, singleFamily)).toBe(
      computeEvidenceCoverage(ten, tenMemberFamily),
    );
  });
});

describe("buildEvidenceMappings", () => {
  it("produces one mapping per evidence id referenced by any hypothesis, deterministically sorted", () => {
    const hypotheses = [
      buildResearchHypothesis({
        hypothesisId: "h1",
        supportingEvidenceIds: ["e2"],
        conflictingEvidenceIds: ["e1"],
      }),
      buildResearchHypothesis({
        hypothesisId: "h2",
        supportingEvidenceIds: ["e1"],
        conflictingEvidenceIds: [],
      }),
    ];
    const mappings = buildEvidenceMappings(hypotheses, [], buildFamiliesForEvidence(["e1", "e2"]));
    expect(mappings.map((m) => m.evidenceId)).toEqual(["e1", "e2"]);

    const e1 = mappings.find((m) => m.evidenceId === "e1")!;
    expect(e1.supportsHypotheses).toEqual(["h2"]);
    expect(e1.conflictsWithHypotheses).toEqual(["h1"]);
    expect(e1.familyId).toBe("family:e1");
  });

  it("carries rank/quality from RankedEvidenceItem when present, null when absent", () => {
    const hypotheses = [buildResearchHypothesis({ supportingEvidenceIds: ["e1"] })];
    const ranked = [
      buildRankedEvidenceItem({
        evidenceId: "e1",
        rank: 3,
        factors: {
          relevance: 1,
          quality: 55,
          directness: 1,
          independence: 1,
          corroboration: 1,
          freshness: 1,
        },
      }),
    ];
    const mappings = buildEvidenceMappings(hypotheses, ranked, []);
    expect(mappings[0].rank).toBe(3);
    expect(mappings[0].qualityScore).toBe(55);

    const unranked = buildEvidenceMappings(hypotheses, [], []);
    expect(unranked[0].rank).toBeNull();
    expect(unranked[0].qualityScore).toBeNull();
  });

  it("returns the same output for the same input across repeated calls (determinism)", () => {
    const hypotheses = [
      buildResearchHypothesis({ hypothesisId: "h1", supportingEvidenceIds: ["e1", "e2"] }),
    ];
    const families = buildFamiliesForEvidence(["e1", "e2"]);
    const first = buildEvidenceMappings(hypotheses, [], families);
    const second = buildEvidenceMappings(hypotheses, [], families);
    expect(first).toEqual(second);
  });
});
