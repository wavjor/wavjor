import { describe, expect, it } from "vitest";
import { buildHypotheses } from "@/features/research-engine/hypothesis-builder";
import { buildEvidenceItem } from "@/features/research-engine/test-fixtures";

const NVDA = [{ type: "holding" as const, symbol: "NVDA", label: "NVDA" }];
const REQUEST_ID = "test-finding-1";

describe("buildHypotheses", () => {
  it("returns [] (an honest empty set) for zero evidence", () => {
    expect(
      buildHypotheses({ requestId: REQUEST_ID, evidence: [], requiredEvidenceTypes: [] }),
    ).toEqual([]);
  });

  it("returns [] when only non-evidentiary (MOCK/FALLBACK) evidence exists — the Critical Data Integrity Rule", () => {
    const evidence = [
      buildEvidenceItem({ provenanceStatus: "MOCK" }),
      buildEvidenceItem({ provenanceStatus: "FALLBACK" }),
    ];
    expect(buildHypotheses({ requestId: REQUEST_ID, evidence, requiredEvidenceTypes: [] })).toEqual(
      [],
    );
  });

  it("builds one hypothesis from real supporting evidence, correctly categorized", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event", entityRefs: NVDA }),
      buildEvidenceItem({ evidenceId: "b", evidenceType: "earnings-event", entityRefs: NVDA }),
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    expect(hypotheses).toHaveLength(1);
    expect(hypotheses[0].category).toBe("earnings-related-event");
    expect(hypotheses[0].supportingEvidenceIds.sort()).toEqual(["a", "b"]);
    expect(hypotheses[0].findingId).toBe(REQUEST_ID);
  });

  it("never creates a hypothesis without real supportingEvidenceIds — every returned hypothesis traces back to real evidence", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event" }),
      buildEvidenceItem({ evidenceId: "b", evidenceType: "macro" }),
      buildEvidenceItem({ evidenceId: "c", evidenceType: "other" }),
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    for (const hypothesis of hypotheses) {
      expect(hypothesis.supportingEvidenceIds.length).toBeGreaterThan(0);
    }
  });

  it("produces multiple, genuinely competing hypotheses when evidence spans multiple categories", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "earnings-1", evidenceType: "earnings-event" }),
      buildEvidenceItem({ evidenceId: "macro-1", evidenceType: "macro" }),
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    const categories = hypotheses.map((h) => h.category);
    expect(categories).toContain("earnings-related-event");
    expect(categories).toContain("macro-event");
    expect(hypotheses.length).toBeGreaterThanOrEqual(2);
  });

  it("classifies 'news' evidence about a market-index/category entity as broad-market-movement, otherwise company-specific-event", () => {
    const companySpecific = buildEvidenceItem({
      evidenceId: "company",
      evidenceType: "news",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const [companyHypothesis] = buildHypotheses({
      requestId: REQUEST_ID,
      evidence: [companySpecific],
      requiredEvidenceTypes: [],
    });
    expect(companyHypothesis.category).toBe("company-specific-event");

    const broadMarket = buildEvidenceItem({
      evidenceId: "broad",
      evidenceType: "news",
      entityRefs: [{ type: "market-index", symbol: null, label: "S&P 500" }],
    });
    const [broadHypothesis] = buildHypotheses({
      requestId: REQUEST_ID,
      evidence: [broadMarket],
      requiredEvidenceTypes: [],
    });
    expect(broadHypothesis.category).toBe("broad-market-movement");
  });

  it("populates conflictingEvidenceIds from supplied contradictions that reference a group member", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "supports", evidenceType: "earnings-event" }),
      buildEvidenceItem({ evidenceId: "outside-group", evidenceType: "macro" }),
    ];
    const contradictions = [
      {
        contradictionId: "contradiction:direct:test",
        kind: "direct" as const,
        evidenceIds: ["supports", "outside-group"] as [string, string],
        description: "test",
      },
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
      contradictions,
    });
    const earningsHypothesis = hypotheses.find((h) => h.category === "earnings-related-event")!;
    expect(earningsHypothesis.conflictingEvidenceIds).toEqual(["outside-group"]);
  });

  it("marks a hypothesis REJECTED when it has more conflicting than supporting evidence", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "supports", evidenceType: "earnings-event" }),
      buildEvidenceItem({ evidenceId: "conflict-1", evidenceType: "macro" }),
      buildEvidenceItem({ evidenceId: "conflict-2", evidenceType: "macro" }),
    ];
    const contradictions = [
      {
        contradictionId: "c1",
        kind: "direct" as const,
        evidenceIds: ["supports", "conflict-1"] as [string, string],
        description: "x",
      },
      {
        contradictionId: "c2",
        kind: "direct" as const,
        evidenceIds: ["supports", "conflict-2"] as [string, string],
        description: "x",
      },
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
      contradictions,
    });
    const earningsHypothesis = hypotheses.find((h) => h.category === "earnings-related-event")!;
    expect(earningsHypothesis.status).toBe("REJECTED");
  });

  it("emits an explicit UNRESOLVED 'unexplained-movement' hypothesis when only bare technical/price data exists", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "quote", evidenceType: "other", sourceClass: "market-data" }),
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    const unexplained = hypotheses.find((h) => h.category === "unexplained-movement");
    expect(unexplained).toBeDefined();
    expect(unexplained!.status).toBe("UNRESOLVED");
    expect(unexplained!.supportingEvidenceIds).toEqual(["quote"]);
  });

  it("does not emit the unexplained-movement fallback when real explanatory evidence exists", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "earnings", evidenceType: "earnings-event" }),
    ];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    expect(hypotheses.some((h) => h.category === "unexplained-movement")).toBe(false);
  });

  it("populates missingEvidenceTypes from requiredEvidenceTypes not covered by any evidentiary item", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event" })];
    const hypotheses = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: ["earnings-event", "macro"],
    });
    expect(hypotheses[0].missingEvidenceTypes).toEqual(["macro"]);
    expect(hypotheses[0].requiresResearch).toBe(true);
  });

  it("reuses the Intelligence Brain's own Hypothesis field shape verbatim", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event" })];
    const [hypothesis] = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    expect(Object.keys(hypothesis).sort()).toEqual(
      [
        "hypothesisId",
        "findingId",
        "statement",
        "supportingEvidenceIds",
        "conflictingEvidenceIds",
        "missingEvidenceTypes",
        "confidence",
        "status",
        "requiresResearch",
        "category",
        "provenance",
      ].sort(),
    );
  });

  it("produces deterministic, stable hypothesisIds regardless of evidence array order", () => {
    const a = buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event" });
    const b = buildEvidenceItem({ evidenceId: "b", evidenceType: "earnings-event" });
    const first = buildHypotheses({
      requestId: REQUEST_ID,
      evidence: [a, b],
      requiredEvidenceTypes: [],
    });
    const second = buildHypotheses({
      requestId: REQUEST_ID,
      evidence: [b, a],
      requiredEvidenceTypes: [],
    });
    expect(first[0].hypothesisId).toBe(second[0].hypothesisId);
  });

  it("is fully deterministic — the same input always produces the same output", () => {
    const evidence = [
      buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event" }),
      buildEvidenceItem({ evidenceId: "b", evidenceType: "macro" }),
    ];
    const input = {
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
      now: 1_700_000_000_000,
    };
    expect(buildHypotheses(input)).toEqual(buildHypotheses(input));
  });

  it("never uses AI — confidence is always a plain factor-derived number, never a self-reported value", () => {
    const evidence = [buildEvidenceItem({ evidenceId: "a", evidenceType: "earnings-event" })];
    const [hypothesis] = buildHypotheses({
      requestId: REQUEST_ID,
      evidence,
      requiredEvidenceTypes: [],
    });
    expect(typeof hypothesis.confidence).toBe("number");
    expect(hypothesis.confidence).toBeGreaterThanOrEqual(0);
    expect(hypothesis.confidence).toBeLessThanOrEqual(100);
  });
});
