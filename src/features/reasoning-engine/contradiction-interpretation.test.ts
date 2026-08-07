import { describe, expect, it } from "vitest";
import {
  contradictionSeverityForHypothesis,
  interpretContradictions,
} from "@/features/reasoning-engine/contradiction-interpretation";
import {
  buildContradiction,
  buildResearchHypothesis,
} from "@/features/reasoning-engine/test-fixtures";
import type { ContradictionKind } from "@/features/research-engine/types";

describe("interpretContradictions — every ContradictionKind", () => {
  const nonDirectCases: Array<{ kind: ContradictionKind; expected: string }> = [
    { kind: "scope-mismatch", expected: "MINOR" },
    { kind: "timing-mismatch", expected: "MINOR" },
    { kind: "fact-vs-interpretation", expected: "MINOR" },
    { kind: "primary-vs-secondary", expected: "MATERIAL" },
    { kind: "unresolved", expected: "MATERIAL" },
  ];

  for (const { kind, expected } of nonDirectCases) {
    it(`classifies "${kind}" as ${expected}`, () => {
      const contradiction = buildContradiction({ kind });
      const [interpreted] = interpretContradictions([contradiction], []);
      expect(interpreted.severity).toBe(expected);
    });
  }

  it('classifies "direct" as MATERIAL when both sides do not anchor two different hypotheses', () => {
    const contradiction = buildContradiction({ kind: "direct", evidenceIds: ["e1", "e2"] });
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
      conflictingEvidenceIds: ["e2"],
    });
    const [interpreted] = interpretContradictions([contradiction], [hypothesis]);
    expect(interpreted.severity).toBe("MATERIAL");
  });

  it('escalates "direct" to SEVERE when both sides anchor two different, independently-supported hypotheses', () => {
    const contradiction = buildContradiction({ kind: "direct", evidenceIds: ["e1", "e2"] });
    const hypothesisA = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
    });
    const hypothesisB = buildResearchHypothesis({
      hypothesisId: "h2",
      supportingEvidenceIds: ["e2"],
    });
    const [interpreted] = interpretContradictions([contradiction], [hypothesisA, hypothesisB]);
    expect(interpreted.severity).toBe("SEVERE");
  });

  it("preserves the original evidenceIds and description verbatim, never resolving a winner", () => {
    const contradiction = buildContradiction({
      kind: "direct",
      evidenceIds: ["e1", "e2"],
      description: "Both real sides, neither resolved.",
    });
    const [interpreted] = interpretContradictions([contradiction], []);
    expect(interpreted.evidenceIds).toEqual(["e1", "e2"]);
    expect(interpreted.description).toBe("Both real sides, neither resolved.");
  });

  it("never mutates the input contradictions array or its objects", () => {
    const contradiction = buildContradiction({ kind: "direct" });
    const frozen = Object.freeze({ ...contradiction });
    expect(() => interpretContradictions([frozen], [])).not.toThrow();
    expect(frozen).toEqual(contradiction);
  });

  it("traces involvedHypothesisIds sorted and deduplicated", () => {
    const contradiction = buildContradiction({ kind: "unresolved", evidenceIds: ["e1", "e2"] });
    const hypotheses = [
      buildResearchHypothesis({ hypothesisId: "hb", supportingEvidenceIds: ["e1"] }),
      buildResearchHypothesis({ hypothesisId: "ha", conflictingEvidenceIds: ["e2"] }),
    ];
    const [interpreted] = interpretContradictions([contradiction], hypotheses);
    expect(interpreted.involvedHypothesisIds).toEqual(["ha", "hb"]);
  });
});

describe("contradictionSeverityForHypothesis", () => {
  it("returns NONE for a hypothesis untouched by any contradiction", () => {
    expect(contradictionSeverityForHypothesis("h1", [])).toBe("NONE");
  });

  it("returns the worst severity among multiple contradictions touching the same hypothesis", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      supportingEvidenceIds: ["e1"],
    });
    const minor = interpretContradictions(
      [buildContradiction({ kind: "scope-mismatch", evidenceIds: ["e1", "e2"] })],
      [hypothesis],
    );
    const severe = interpretContradictions(
      [buildContradiction({ kind: "direct", evidenceIds: ["e1", "e3"] })],
      [hypothesis, buildResearchHypothesis({ hypothesisId: "h2", supportingEvidenceIds: ["e3"] })],
    );
    const worst = contradictionSeverityForHypothesis("h1", [...minor, ...severe]);
    expect(worst).toBe("SEVERE");
  });
});
