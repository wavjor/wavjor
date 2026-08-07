import { beforeEach, describe, expect, it, vi } from "vitest";
import { runResearch } from "@/features/research-engine/orchestrator";
import { clearResearchCache } from "@/features/research-engine/cache";
import {
  buildEvidenceItem,
  buildFakeCollector,
  buildResearchRequest,
  buildThrowingCollector,
} from "@/features/research-engine/test-fixtures";

describe("runResearch (Orchestrator skeleton)", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("returns COMPLETED for a fake collector returning enough evidence covering every required type", async () => {
    const request = buildResearchRequest({
      missingEvidenceTypes: ["news"],
      maximumCostClass: "LOW",
    });
    const evidence = [
      buildEvidenceItem({ evidenceType: "news", sourceTier: "primary" }),
      buildEvidenceItem({ evidenceType: "news" }),
      buildEvidenceItem({ evidenceType: "news" }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.status).toBe("COMPLETED");
    expect(result.confidence.tier).toBe("HIGH");
    expect(result.sourceCount).toBe(3);
  });

  it("returns INSUFFICIENT_EVIDENCE when the collector finds nothing", async () => {
    const request = buildResearchRequest();
    const result = await runResearch(request, { collectEvidence: buildFakeCollector([]) });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("returns FAILED without ever invoking the collector when the cost ceiling is ZERO", async () => {
    const request = buildResearchRequest({ maximumCostClass: "ZERO" });
    const collector = vi.fn(async () => [buildEvidenceItem()]);
    const result = await runResearch(request, { collectEvidence: collector });
    expect(result.status).toBe("FAILED");
    expect(result.failureMetadata?.reason).toContain("ZERO");
    expect(collector).not.toHaveBeenCalled();
  });

  it("returns FAILED (not a thrown error) when the collector itself throws", async () => {
    const request = buildResearchRequest();
    const result = await runResearch(request, {
      collectEvidence: buildThrowingCollector("Connector timed out."),
    });
    expect(result.status).toBe("FAILED");
    expect(result.failureMetadata?.reason).toBe("Connector timed out.");
  });

  it("truncates evidence exceeding maximumSourceCount and reports PARTIAL", async () => {
    const request = buildResearchRequest({ maximumSourceCount: 2, missingEvidenceTypes: ["news"] });
    const evidence = [
      buildEvidenceItem({ evidenceType: "news" }),
      buildEvidenceItem({ evidenceType: "news" }),
      buildEvidenceItem({ evidenceType: "news" }),
      buildEvidenceItem({ evidenceType: "news" }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.status).toBe("PARTIAL");
    expect(result.sourceCount).toBe(2);
  });

  it("is idempotent for an equivalent request — the collector runs exactly once across two calls", async () => {
    const request = buildResearchRequest({ findingId: "cache-test-finding" });
    const collector = vi.fn(async () => [buildEvidenceItem()]);
    const first = await runResearch(request, { collectEvidence: collector });
    const second = await runResearch(buildResearchRequest({ findingId: "cache-test-finding" }), {
      collectEvidence: collector,
    });
    expect(collector).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
  });

  it("re-collects for a genuinely different request (different question -> different fingerprint)", async () => {
    const collector = vi.fn(async () => [buildEvidenceItem()]);
    await runResearch(buildResearchRequest({ researchQuestion: "Question A" }), {
      collectEvidence: collector,
    });
    await runResearch(buildResearchRequest({ researchQuestion: "Question B" }), {
      collectEvidence: collector,
    });
    expect(collector).toHaveBeenCalledTimes(2);
  });

  it("never throws even when the collector rejects with a non-Error value", async () => {
    const request = buildResearchRequest();
    const collector = async () => {
      throw "a plain string rejection";
    };
    const result = await runResearch(request, { collectEvidence: collector });
    expect(result.status).toBe("FAILED");
    expect(result.failureMetadata?.reason).toBe("Evidence collection failed.");
  });
});

describe("runResearch — Phase 2B: Dedup + Verification run uniformly on every collector's output", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("only mock/fallback evidence collected -> INSUFFICIENT_EVIDENCE, never silently promoted", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"] });
    const evidence = [
      buildEvidenceItem({ evidenceType: "news", provenanceStatus: "MOCK" }),
      buildEvidenceItem({ evidenceType: "news", provenanceStatus: "FALLBACK" }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.supportingEvidenceIds).toEqual([]);
  });

  it("duplicate reporting does not inflate independentSourceCount", async () => {
    const request = buildResearchRequest({
      missingEvidenceTypes: ["news"],
      maximumSourceCount: 10,
    });
    const evidence = Array.from({ length: 5 }, (_, index) =>
      buildEvidenceItem({
        evidenceId: `wire-copy-${index}`,
        evidenceType: "news",
        statement: "Reuters: NVDA announces new AI chip architecture beating expectations.",
        provenanceStatus: "LIVE",
      }),
    );
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.sourceCount).toBe(5);
    expect(result.independentSourceCount).toBe(1);
  });

  it("genuinely independent evidentiary items each count toward independentSourceCount", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"] });
    const evidence = [
      buildEvidenceItem({
        evidenceId: "a",
        evidenceType: "news",
        statement: "NVDA earnings beat expectations.",
      }),
      buildEvidenceItem({
        evidenceId: "b",
        evidenceType: "news",
        statement: "The Federal Reserve held rates steady.",
      }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.independentSourceCount).toBe(2);
  });

  it("a mock duplicate of a real item never becomes canonical — the real one still supports the result", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"] });
    const statement = "NVDA announces new AI chip architecture.";
    const evidence = [
      buildEvidenceItem({
        evidenceId: "mock-copy",
        evidenceType: "news",
        statement,
        provenanceStatus: "MOCK",
      }),
      buildEvidenceItem({
        evidenceId: "real-copy",
        evidenceType: "news",
        statement,
        provenanceStatus: "LIVE",
      }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.supportingEvidenceIds).toEqual(["real-copy"]);
    expect(result.independentSourceCount).toBe(1);
  });

  it("an evidentiary item that fails verification (future-dated) is excluded from support", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"] });
    const evidence = [
      buildEvidenceItem({
        evidenceType: "news",
        provenanceStatus: "LIVE",
        publishedAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
      }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.supportingEvidenceIds).toEqual([]);
  });
});

describe("runResearch — Phase 2C.3: full pipeline wiring (Quality -> Rank -> Contradictions -> Hypotheses -> Advanced Confidence)", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("wires real contradiction detection, hypothesis building, ranking, and advanced confidence into every ResearchResult", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"] });
    const evidence = [
      buildEvidenceItem({
        evidenceId: "up",
        evidenceType: "news",
        sourceTier: "primary",
        statement: "NVDA is trading at 142.18 USD, up 5.00% today.",
      }),
      buildEvidenceItem({
        evidenceId: "down",
        evidenceType: "news",
        sourceTier: "primary",
        statement: "NVDA shares fell sharply, down 6.00% amid concerns.",
      }),
    ];

    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });

    // Contradiction Engine ran for real and flowed into status resolution.
    expect(result.status).toBe("CONFLICTING_EVIDENCE");
    expect(result.contradictions.length).toBeGreaterThan(0);
    expect(result.contradictions[0].kind).toBe("direct");
    expect(result.contradictions[0].evidenceIds.slice().sort()).toEqual(["down", "up"]);

    // Hypothesis Builder ran for real over the same evidence.
    expect(result.hypotheses.length).toBeGreaterThan(0);
    expect(result.hypotheses.some((h) => h.category === "company-specific-event")).toBe(true);
    expect(result.hypothesisSummary.kind).not.toBe("insufficient-evidence");

    // Ranking Engine ran for real (both supporting items are ranked, 1-based).
    expect(result.rankedEvidence).toHaveLength(2);
    expect(result.rankedEvidence.map((r) => r.rank).sort()).toEqual([1, 2]);

    // Advanced Confidence Engine ran for real over the same evidence/quality.
    expect(result.advancedConfidence).not.toBeNull();
    expect(result.advancedConfidence!.factors.evidenceCount).toBe(result.sourceCount);
  });

  it("ranking affects the final supportingEvidenceIds/evidenceSummary order — best evidence first, regardless of collection order", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"], maximumSourceCount: 5 });
    const lowQuality = buildEvidenceItem({
      evidenceId: "low-quality",
      sourceId: "forum-source",
      evidenceType: "news",
      sourceAuthorityTier: 3,
      directness: "indirect",
      sourceClass: "social-weak-signal",
      statement: "Some anonymous forum post speculates about NVDA's roadmap.",
      publishedAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    });
    const highQuality = buildEvidenceItem({
      evidenceId: "high-quality",
      sourceId: "regulatory-source",
      evidenceType: "news",
      sourceAuthorityTier: 1,
      directness: "direct",
      sourceClass: "regulatory-filing",
      statement: "NVDA files an official regulatory disclosure confirming its quarterly results.",
      publishedAt: new Date().toISOString(),
    });
    // Collected in low-quality-first order — ranking must still present the
    // real, computed best-evidence-first order in the final result.
    const result = await runResearch(request, {
      collectEvidence: buildFakeCollector([lowQuality, highQuality]),
    });

    expect(result.supportingEvidenceIds).toEqual(["high-quality", "low-quality"]);
    expect(result.rankedEvidence[0].evidenceId).toBe("high-quality");
    expect(result.rankedEvidence[0].rank).toBe(1);
  });

  it("a genuine contradiction moves status to CONFLICTING_EVIDENCE even when both items would otherwise be COMPLETED-eligible", async () => {
    const request = buildResearchRequest({ missingEvidenceTypes: ["news"] });
    const agreeing = [
      buildEvidenceItem({
        evidenceId: "a",
        evidenceType: "news",
        statement: "NVDA is trading at 142.00 USD, up 5.00% today.",
      }),
      buildEvidenceItem({
        evidenceId: "b",
        evidenceType: "news",
        statement: "NVDA is trading at 142.30 USD, up 5.20% today.",
      }),
    ];
    const agreeingResult = await runResearch(request, {
      collectEvidence: buildFakeCollector(agreeing),
    });
    expect(agreeingResult.status).toBe("COMPLETED");
    expect(agreeingResult.contradictions).toEqual([]);

    const conflicting = [
      buildEvidenceItem({
        evidenceId: "c",
        evidenceType: "news",
        statement: "NVDA is trading at 142.00 USD, up 5.00% today.",
      }),
      buildEvidenceItem({
        evidenceId: "d",
        evidenceType: "news",
        statement: "NVDA shares fell sharply, down 6.00% amid concerns.",
      }),
    ];
    const conflictingResult = await runResearch(
      buildResearchRequest({ missingEvidenceTypes: ["news"], findingId: "conflict-finding" }),
      { collectEvidence: buildFakeCollector(conflicting) },
    );
    expect(conflictingResult.status).toBe("CONFLICTING_EVIDENCE");
    expect(conflictingResult.contradictions.length).toBeGreaterThan(0);
  });

  it("hypotheses reflect the real evidence category composition (earnings vs. macro produce distinct, competing hypotheses)", async () => {
    const request = buildResearchRequest({
      missingEvidenceTypes: ["news"],
      findingId: "hypotheses-finding",
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "earnings-1", evidenceType: "earnings-event" }),
      buildEvidenceItem({ evidenceId: "macro-1", evidenceType: "macro" }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });

    const categories = result.hypotheses.map((h) => h.category);
    expect(categories).toContain("earnings-related-event");
    expect(categories).toContain("macro-event");
    for (const hypothesis of result.hypotheses) {
      expect(hypothesis.supportingEvidenceIds.length).toBeGreaterThan(0);
    }
  });

  it("advancedConfidence is a real, independent computation — never a copy of the count-only confidence tier", async () => {
    const request = buildResearchRequest({
      missingEvidenceTypes: ["news"],
      findingId: "advanced-confidence-finding",
    });
    const evidence = [
      buildEvidenceItem({ evidenceId: "only-item", evidenceType: "news", sourceTier: "secondary" }),
    ];
    const result = await runResearch(request, { collectEvidence: buildFakeCollector(evidence) });

    expect(result.advancedConfidence).not.toBeNull();
    // A single, non-primary, non-independent-corroborated source should
    // never earn the Advanced Confidence Engine's HIGH tier (it requires
    // >=2 independent sources), even though basic count-only confidence
    // logic differs.
    expect(result.advancedConfidence!.tier).not.toBe("HIGH");
    expect(result.advancedConfidence!.factors.independentSourceCount).toBe(1);
  });
});
