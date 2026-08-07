import { describe, expect, it } from "vitest";
import { determineCausalLanguageTier } from "@/features/reasoning-engine/causal-boundaries";
import {
  buildEvidenceItem,
  buildFamiliesForEvidence,
  buildResearchHypothesis,
} from "@/features/reasoning-engine/test-fixtures";
import type { EvidenceItem } from "@/features/research-engine/types";

function evidenceMap(items: EvidenceItem[]): Map<string, EvidenceItem> {
  return new Map(items.map((item) => [item.evidenceId, item]));
}

/** A hypothesis + evidence combination that trips no rule at all — the clean baseline every individual-rule test starts from and overrides. */
function cleanBaseline() {
  const evidence = buildEvidenceItem({
    evidenceId: "e1",
    directness: "direct",
    sourceTier: "primary",
  });
  const hypothesis = buildResearchHypothesis({
    hypothesisId: "h1",
    category: "company-specific-event",
    supportingEvidenceIds: ["e1"],
    confidence: 80,
  });
  return {
    hypothesis,
    allHypotheses: [hypothesis],
    evidenceById: evidenceMap([evidence]),
    families: buildFamiliesForEvidence(["e1"]),
    freshness: "CURRENT" as const,
    contradictionSeverity: "NONE" as const,
  };
}

describe("determineCausalLanguageTier — base tier from confidence", () => {
  it("reaches CAUSED_BY with no rule firing when the evidence is genuinely clean", () => {
    const assessment = determineCausalLanguageTier(cleanBaseline());
    expect(assessment.tier).toBe("CAUSED_BY");
    expect(assessment.reasons).toEqual([]);
  });

  it("scales down through the tiers as confidence drops, with no rule firing", () => {
    const base = cleanBaseline();
    expect(
      determineCausalLanguageTier({ ...base, hypothesis: { ...base.hypothesis, confidence: 50 } })
        .tier,
    ).toBe("LIKELY_CONTRIBUTED_TO");
    expect(
      determineCausalLanguageTier({ ...base, hypothesis: { ...base.hypothesis, confidence: 30 } })
        .tier,
    ).toBe("CONSISTENT_WITH");
    expect(
      determineCausalLanguageTier({ ...base, hypothesis: { ...base.hypothesis, confidence: 10 } })
        .tier,
    ).toBe("MAY_BE_RELATED_TO");
    expect(
      determineCausalLanguageTier({ ...base, hypothesis: { ...base.hypothesis, confidence: 0 } })
        .tier,
    ).toBe("INSUFFICIENT_EVIDENCE");
  });
});

describe("rule: correlation does not establish causation", () => {
  it("caps a technical-liquidity-movement hypothesis at CONSISTENT_WITH regardless of confidence", () => {
    const base = cleanBaseline();
    const hypothesis = {
      ...base.hypothesis,
      category: "technical-liquidity-movement" as const,
      confidence: 95,
    };
    const assessment = determineCausalLanguageTier({
      ...base,
      hypothesis,
      allHypotheses: [hypothesis],
    });
    expect(assessment.tier).toBe("CONSISTENT_WITH");
    expect(assessment.reasons).toContain("correlation-not-causation");
  });

  it("caps an unexplained-movement hypothesis the same way", () => {
    const base = cleanBaseline();
    const hypothesis = {
      ...base.hypothesis,
      category: "unexplained-movement" as const,
      confidence: 95,
    };
    const assessment = determineCausalLanguageTier({
      ...base,
      hypothesis,
      allHypotheses: [hypothesis],
    });
    expect(assessment.tier).toBe("CONSISTENT_WITH");
  });

  it("does not fire for a real narrative category", () => {
    const assessment = determineCausalLanguageTier(cleanBaseline());
    expect(assessment.reasons).not.toContain("correlation-not-causation");
  });
});

describe("rule: timing alone does not establish causation", () => {
  it("caps a narrative-category hypothesis at MAY_BE_RELATED_TO when all support is indirect", () => {
    const base = cleanBaseline();
    const indirectEvidence = buildEvidenceItem({ evidenceId: "e1", directness: "indirect" });
    const assessment = determineCausalLanguageTier({
      ...base,
      evidenceById: evidenceMap([indirectEvidence]),
    });
    expect(assessment.tier).toBe("MAY_BE_RELATED_TO");
    expect(assessment.reasons).toContain("timing-alone-insufficient");
  });

  it("does not fire when at least one direct supporting item exists", () => {
    const assessment = determineCausalLanguageTier(cleanBaseline());
    expect(assessment.reasons).not.toContain("timing-alone-insufficient");
  });
});

describe("rule: sector-wide movement weakens company-specific causation", () => {
  it("downgrades a company-specific hypothesis one tier when a confident co-existing sector hypothesis exists", () => {
    const base = cleanBaseline();
    const sectorHypothesis = buildResearchHypothesis({
      hypothesisId: "h-sector",
      category: "sector-movement",
      confidence: 60,
    });
    const assessment = determineCausalLanguageTier({
      ...base,
      allHypotheses: [base.hypothesis, sectorHypothesis],
    });
    expect(assessment.tier).toBe("LIKELY_CONTRIBUTED_TO");
    expect(assessment.reasons).toContain("sector-weakens-company-specific");
  });

  it("also applies for a broad-market-movement co-existing hypothesis", () => {
    const base = cleanBaseline();
    const marketHypothesis = buildResearchHypothesis({
      hypothesisId: "h-market",
      category: "broad-market-movement",
      confidence: 55,
    });
    const assessment = determineCausalLanguageTier({
      ...base,
      allHypotheses: [base.hypothesis, marketHypothesis],
    });
    expect(assessment.reasons).toContain("sector-weakens-company-specific");
  });

  it("does not fire when the co-existing sector hypothesis is below the confidence floor", () => {
    const base = cleanBaseline();
    const weakSectorHypothesis = buildResearchHypothesis({
      hypothesisId: "h-sector",
      category: "sector-movement",
      confidence: 20,
    });
    const assessment = determineCausalLanguageTier({
      ...base,
      allHypotheses: [base.hypothesis, weakSectorHypothesis],
    });
    expect(assessment.reasons).not.toContain("sector-weakens-company-specific");
  });

  it("does not apply to non-company-specific categories", () => {
    const base = cleanBaseline();
    const hypothesis = { ...base.hypothesis, category: "earnings-related-event" as const };
    const sectorHypothesis = buildResearchHypothesis({
      category: "sector-movement",
      confidence: 90,
    });
    const assessment = determineCausalLanguageTier({
      ...base,
      hypothesis,
      allHypotheses: [hypothesis, sectorHypothesis],
    });
    expect(assessment.reasons).not.toContain("sector-weakens-company-specific");
  });
});

describe("rule: one weak secondary source cannot establish cause", () => {
  it("caps at MAY_BE_RELATED_TO when the sole independent family's canonical evidence is secondary", () => {
    const base = cleanBaseline();
    const secondaryEvidence = buildEvidenceItem({ evidenceId: "e1", sourceTier: "secondary" });
    const assessment = determineCausalLanguageTier({
      ...base,
      evidenceById: evidenceMap([secondaryEvidence]),
    });
    expect(assessment.tier).toBe("MAY_BE_RELATED_TO");
    expect(assessment.reasons).toContain("single-weak-secondary-source");
  });

  it("does not fire when two independent (non-duplicate-family) sources support it", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1", "e2"],
      confidence: 80,
    });
    const e1 = buildEvidenceItem({ evidenceId: "e1", sourceTier: "secondary" });
    const e2 = buildEvidenceItem({ evidenceId: "e2", sourceTier: "primary" });
    const assessment = determineCausalLanguageTier({
      hypothesis,
      allHypotheses: [hypothesis],
      evidenceById: evidenceMap([e1, e2]),
      families: buildFamiliesForEvidence(["e1", "e2"]),
      freshness: "CURRENT",
      contradictionSeverity: "NONE",
    });
    expect(assessment.reasons).not.toContain("single-weak-secondary-source");
  });
});

describe("rule: duplicate-family reports count once", () => {
  it("still treats ten duplicate-family copies of one secondary source as ONE weak source, capping the tier", () => {
    const memberIds = Array.from({ length: 10 }, (_, i) => `e${i}`);
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: memberIds,
      confidence: 80,
    });
    const canonical = buildEvidenceItem({ evidenceId: "e0", sourceTier: "secondary" });
    const evidenceById = evidenceMap([
      canonical,
      ...memberIds
        .slice(1)
        .map((id) => buildEvidenceItem({ evidenceId: id, sourceTier: "secondary" })),
    ]);
    const family = {
      familyId: "fam-1",
      canonicalEvidenceId: "e0",
      memberEvidenceIds: memberIds,
      reason: "identical-fingerprint" as const,
      canonicalSelectionReason: "test",
      contributesIndependentSource: true,
    };
    const assessment = determineCausalLanguageTier({
      hypothesis,
      allHypotheses: [hypothesis],
      evidenceById,
      families: [family],
      freshness: "CURRENT",
      contradictionSeverity: "NONE",
    });
    // Ten raw items, but exactly one independent family — the single-weak-
    // secondary-source rule fires exactly as it would for one item alone.
    expect(assessment.reasons).toContain("single-weak-secondary-source");
    expect(assessment.tier).toBe("MAY_BE_RELATED_TO");
  });
});

describe("rule: weak social sources cannot independently establish a conclusion", () => {
  it("forces INSUFFICIENT_EVIDENCE regardless of confidence when the sole support is social-weak-signal", () => {
    const base = cleanBaseline();
    const socialEvidence = buildEvidenceItem({
      evidenceId: "e1",
      sourceClass: "social-weak-signal",
      sourceTier: "secondary",
    });
    const hypothesis = { ...base.hypothesis, confidence: 95 };
    const assessment = determineCausalLanguageTier({
      ...base,
      hypothesis,
      allHypotheses: [hypothesis],
      evidenceById: evidenceMap([socialEvidence]),
    });
    expect(assessment.tier).toBe("INSUFFICIENT_EVIDENCE");
    expect(assessment.reasons).toContain("weak-social-source-insufficient");
  });

  it("does not fire when a social-weak-signal source is merely one of several independent supports", () => {
    const hypothesis = buildResearchHypothesis({
      hypothesisId: "h1",
      category: "company-specific-event",
      supportingEvidenceIds: ["e1", "e2"],
      confidence: 80,
    });
    const social = buildEvidenceItem({ evidenceId: "e1", sourceClass: "social-weak-signal" });
    const primary = buildEvidenceItem({ evidenceId: "e2", sourceTier: "primary" });
    const assessment = determineCausalLanguageTier({
      hypothesis,
      allHypotheses: [hypothesis],
      evidenceById: evidenceMap([social, primary]),
      families: buildFamiliesForEvidence(["e1", "e2"]),
      freshness: "CURRENT",
      contradictionSeverity: "NONE",
    });
    expect(assessment.reasons).not.toContain("weak-social-source-insufficient");
  });
});

describe("rule: stale evidence cannot establish a current cause", () => {
  it("caps at MAY_BE_RELATED_TO when freshness is STALE", () => {
    const base = cleanBaseline();
    const assessment = determineCausalLanguageTier({ ...base, freshness: "STALE" });
    expect(assessment.tier).toBe("MAY_BE_RELATED_TO");
    expect(assessment.reasons).toContain("stale-evidence");
  });

  it("does not fire for CURRENT or AGING freshness", () => {
    const base = cleanBaseline();
    expect(determineCausalLanguageTier({ ...base, freshness: "CURRENT" }).reasons).not.toContain(
      "stale-evidence",
    );
    expect(determineCausalLanguageTier({ ...base, freshness: "AGING" }).reasons).not.toContain(
      "stale-evidence",
    );
  });
});

describe("rule: severe contradictions cap causal language", () => {
  it("caps at CONSISTENT_WITH when contradictionSeverity is SEVERE", () => {
    const base = cleanBaseline();
    const assessment = determineCausalLanguageTier({ ...base, contradictionSeverity: "SEVERE" });
    expect(assessment.tier).toBe("CONSISTENT_WITH");
    expect(assessment.reasons).toContain("severe-contradiction-cap");
  });

  it("does not fire for NONE, MINOR, or MATERIAL severity", () => {
    const base = cleanBaseline();
    for (const severity of ["NONE", "MINOR", "MATERIAL"] as const) {
      expect(
        determineCausalLanguageTier({ ...base, contradictionSeverity: severity }).reasons,
      ).not.toContain("severe-contradiction-cap");
    }
  });
});

describe("rule stacking and determinism", () => {
  it("applies multiple caps together, never exceeding the tightest applicable cap", () => {
    const base = cleanBaseline();
    const staleAndSevere = determineCausalLanguageTier({
      ...base,
      freshness: "STALE",
      contradictionSeverity: "SEVERE",
    });
    // stale-evidence (MAY_BE_RELATED_TO) is tighter than severe-contradiction
    // (CONSISTENT_WITH) and is applied first — the tightest actual result
    // always wins, and a later cap that wouldn't tighten it further is not
    // separately recorded as having "fired."
    expect(staleAndSevere.tier).toBe("MAY_BE_RELATED_TO");
    expect(staleAndSevere.reasons).toContain("stale-evidence");

    // With only the (looser) severe-contradiction cap in play, it fires on its own.
    const severeOnly = determineCausalLanguageTier({ ...base, contradictionSeverity: "SEVERE" });
    expect(severeOnly.tier).toBe("CONSISTENT_WITH");
    expect(severeOnly.reasons).toContain("severe-contradiction-cap");
  });

  it("never mutates the input hypothesis or evidence objects", () => {
    const base = cleanBaseline();
    const frozenHypothesis = Object.freeze({ ...base.hypothesis });
    expect(() =>
      determineCausalLanguageTier({
        ...base,
        hypothesis: frozenHypothesis,
        allHypotheses: [frozenHypothesis],
      }),
    ).not.toThrow();
    expect(frozenHypothesis).toEqual(base.hypothesis);
  });

  it("is deterministic across repeated calls with the same input", () => {
    const input = cleanBaseline();
    expect(determineCausalLanguageTier(input)).toEqual(determineCausalLanguageTier(input));
  });
});
