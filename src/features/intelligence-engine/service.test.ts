import { beforeEach, describe, expect, it } from "vitest";
import { compressResearchFindings } from "@/features/intelligence-engine/service";
import { clearResearchCache } from "@/features/research-engine/cache";
import { runResearch } from "@/features/research-engine/orchestrator";
import {
  buildEvidenceItem,
  buildFakeCollector,
  buildResearchRequest,
} from "@/features/research-engine/test-fixtures";
import type { BrainOutput } from "@/features/intelligence-engine/brain/types";
import type { ResearchRequest } from "@/features/research-engine/types";

function buildBrainOutput(researchRequests: ResearchRequest[]): BrainOutput {
  return {
    compoundFindings: [],
    conflictFindings: [],
    ranked: [],
    evidenceGraph: { nodes: [], edges: [] },
    reasoningRequests: [],
    researchRequests,
    decisions: [],
    hypothesesByFinding: {},
    nextConsideration: null,
    relevanceAdjustments: [],
  };
}

/**
 * Phase 2C.3 — proves "same ResearchResult used by Dashboard and Ask
 * Wavjor": `compressResearchFindings()` is the one function that folds
 * research into Ask Wavjor's `PersonalIntelligenceContext`
 * (`buildIntelligenceContextSummaries()`), and it reads from the exact same
 * Research Engine cache (`peekCachedResearchResult()`,
 * `research-engine/cache.ts`) the Dashboard's own
 * `getResearchStatusForFindingAction()` reads from — never a second,
 * independently-computed research result.
 */
describe("compressResearchFindings (Phase 2C.3 — Ask Wavjor reads the Dashboard's own cached ResearchResult)", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("returns [] when the Brain produced no research requests at all", () => {
    expect(compressResearchFindings(buildBrainOutput([]))).toEqual([]);
  });

  it("skips a request the Brain marked researchRequired: false — never researches on Ask Wavjor's behalf", () => {
    const notRequired = buildResearchRequest({
      findingId: "not-required",
      researchRequired: false,
    });
    expect(compressResearchFindings(buildBrainOutput([notRequired]))).toEqual([]);
  });

  it("skips a researchRequired finding that has no cached result yet — never triggers research itself", () => {
    const neverResearched = buildResearchRequest({ findingId: "never-researched" });
    expect(compressResearchFindings(buildBrainOutput([neverResearched]))).toEqual([]);
  });

  it("reflects the EXACT same ResearchResult the Dashboard/drawer would read for an already-researched finding", async () => {
    const request = buildResearchRequest({
      findingId: "already-researched",
      missingEvidenceTypes: ["news"],
    });
    const produced = await runResearch(request, {
      collectEvidence: buildFakeCollector([
        buildEvidenceItem({ evidenceType: "news", sourceTier: "primary" }),
        buildEvidenceItem({ evidenceType: "news" }),
      ]),
    });

    const [compressed] = compressResearchFindings(buildBrainOutput([request]));

    expect(compressed).toBeDefined();
    expect(compressed.findingId).toBe("already-researched");
    expect(compressed.question).toBe(produced.question);
    expect(compressed.status).toBe(produced.status);
    expect(compressed.confidenceTier).toBe(produced.confidence.tier);
    expect(compressed.evidenceSummary).toBe(produced.evidenceSummary);
    expect(compressed.sourceCount).toBe(produced.sourceCount);
    expect(compressed.independentSourceCount).toBe(produced.independentSourceCount);
    expect(compressed.contradictionCount).toBe(produced.contradictions.length);
    expect(compressed.hypothesisCount).toBe(produced.hypotheses.length);
  });

  it("never carries a raw evidence item, evidence id, or connector payload — compressed summary only", async () => {
    const request = buildResearchRequest({
      findingId: "compressed-only",
      missingEvidenceTypes: ["news"],
    });
    await runResearch(request, {
      collectEvidence: buildFakeCollector([buildEvidenceItem({ evidenceType: "news" })]),
    });

    const [compressed] = compressResearchFindings(buildBrainOutput([request]));
    const keys = Object.keys(compressed);
    expect(keys).toEqual([
      "findingId",
      "question",
      "status",
      "confidenceTier",
      "evidenceSummary",
      "sourceCount",
      "independentSourceCount",
      "contradictionCount",
      "hypothesisCount",
    ]);
  });
});
