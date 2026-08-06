import { describe, expect, it } from "vitest";
import { verifyEvidence } from "@/features/research-engine/verification";
import { buildEvidenceItem, buildResearchRequest } from "@/features/research-engine/test-fixtures";

const NOW = new Date("2026-06-15T12:00:00Z").getTime();

describe("verifyEvidence", () => {
  it("passes date-validity/not-future-dated for a real, sensible ISO timestamp", () => {
    const item = buildEvidenceItem({ publishedAt: new Date(NOW - 3_600_000).toISOString() });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.checks["date-validity"]).toBe("pass");
    expect(result.checks["not-future-dated"]).toBe("pass");
  });

  it("marks date checks unverifiable when publishedAt is null", () => {
    const item = buildEvidenceItem({ publishedAt: null });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.checks["date-validity"]).toBe("unverifiable");
    expect(result.checks["not-future-dated"]).toBe("unverifiable");
  });

  it("fails not-future-dated for a timestamp clearly in the future", () => {
    const item = buildEvidenceItem({ publishedAt: new Date(NOW + 10 * 3_600_000).toISOString() });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.checks["not-future-dated"]).toBe("fail");
    expect(result.overallStatus).toBe("failed");
  });

  it("passes entity-match when the item references a symbol the request actually asked about", () => {
    const request = buildResearchRequest({
      targetEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const item = buildEvidenceItem({
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const [result] = verifyEvidence([item], request, NOW);
    expect(result.checks["entity-match"]).toBe("pass");
  });

  it("fails entity-match when the item references a symbol the request never asked about", () => {
    const request = buildResearchRequest({
      targetEntities: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const item = buildEvidenceItem({
      entityRefs: [{ type: "holding", symbol: "AAPL", label: "AAPL" }],
    });
    const [result] = verifyEvidence([item], request, NOW);
    expect(result.checks["entity-match"]).toBe("fail");
  });

  it("passes source-reference-valid for a real https URL", () => {
    const item = buildEvidenceItem({ sourceUrl: "https://reuters.com/article" });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.checks["source-reference-valid"]).toBe("pass");
  });

  it("fails source-reference-valid for the '#' placeholder URL", () => {
    const item = buildEvidenceItem({ sourceUrl: "#" });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.checks["source-reference-valid"]).toBe("fail");
  });

  it("marks source-reference-valid unverifiable when there is no URL at all", () => {
    const item = buildEvidenceItem({ sourceUrl: null });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.checks["source-reference-valid"]).toBe("unverifiable");
  });

  it("passes real-provenance only for LIVE/CACHED_LIVE, fails for MOCK/FALLBACK", () => {
    const live = buildEvidenceItem({ provenanceStatus: "LIVE" });
    const mock = buildEvidenceItem({ provenanceStatus: "MOCK" });
    const [liveResult] = verifyEvidence([live], buildResearchRequest(), NOW);
    const [mockResult] = verifyEvidence([mock], buildResearchRequest(), NOW);
    expect(liveResult.checks["real-provenance"]).toBe("pass");
    expect(mockResult.checks["real-provenance"]).toBe("fail");
    expect(mockResult.overallStatus).toBe("failed");
  });

  it("passes market-consistency when a claimed percent move roughly matches a real market-data item for the same entity", () => {
    const marketData = buildEvidenceItem({
      sourceClass: "market-data",
      statement: "NVDA is trading at 142.18 USD, up 5.00% today.",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const news = buildEvidenceItem({
      sourceClass: "high-quality-news",
      statement: "NVDA shares rose about 5% on strong demand.",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const results = verifyEvidence([marketData, news], buildResearchRequest(), NOW);
    const newsResult = results.find((r) => r.evidenceId === news.evidenceId)!;
    expect(newsResult.checks["market-consistency"]).toBe("pass");
  });

  it("fails market-consistency when a claimed percent move contradicts real market data", () => {
    const marketData = buildEvidenceItem({
      sourceClass: "market-data",
      statement: "NVDA is trading at 142.18 USD, up 1.00% today.",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const news = buildEvidenceItem({
      sourceClass: "high-quality-news",
      statement: "NVDA shares crashed 40% today.",
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const results = verifyEvidence([marketData, news], buildResearchRequest(), NOW);
    const newsResult = results.find((r) => r.evidenceId === news.evidenceId)!;
    expect(newsResult.checks["market-consistency"]).toBe("fail");
    expect(newsResult.overallStatus).toBe("failed");
  });

  it("marks market-consistency unverifiable when no comparable market-data item exists", () => {
    const news = buildEvidenceItem({
      sourceClass: "high-quality-news",
      statement: "NVDA shares rose 5% today.",
    });
    const [result] = verifyEvidence([news], buildResearchRequest(), NOW);
    expect(result.checks["market-consistency"]).toBe("unverifiable");
  });

  it("passes freshness for recent evidence and fails for evidence older than the staleness window", () => {
    const fresh = buildEvidenceItem({ publishedAt: new Date(NOW - 24 * 3_600_000).toISOString() });
    const stale = buildEvidenceItem({ publishedAt: new Date(NOW - 60 * 86_400_000).toISOString() });
    const [freshResult] = verifyEvidence([fresh], buildResearchRequest(), NOW);
    const [staleResult] = verifyEvidence([stale], buildResearchRequest(), NOW);
    expect(freshResult.checks.freshness).toBe("pass");
    expect(staleResult.checks.freshness).toBe("fail");
  });

  it("flags an older item as superseded when a newer item from the same source/entity exists", () => {
    const older = buildEvidenceItem({
      evidenceId: "older",
      sourceId: "same-source",
      publishedAt: new Date(NOW - 2 * 3_600_000).toISOString(),
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const newer = buildEvidenceItem({
      evidenceId: "newer",
      sourceId: "same-source",
      publishedAt: new Date(NOW - 1 * 3_600_000).toISOString(),
      entityRefs: [{ type: "holding", symbol: "NVDA", label: "NVDA" }],
    });
    const results = verifyEvidence([older, newer], buildResearchRequest(), NOW);
    const olderResult = results.find((r) => r.evidenceId === "older")!;
    const newerResult = results.find((r) => r.evidenceId === "newer")!;
    expect(olderResult.checks["not-superseded"]).toBe("fail");
    expect(newerResult.checks["not-superseded"]).toBe("pass");
  });

  it("does not flag two items with the exact same timestamp as superseding each other", () => {
    const a = buildEvidenceItem({ evidenceId: "a", sourceId: "same-source" });
    const b = buildEvidenceItem({ evidenceId: "b", sourceId: "same-source" });
    const results = verifyEvidence([a, b], buildResearchRequest(), NOW);
    for (const result of results) {
      expect(result.checks["not-superseded"]).toBe("pass");
    }
  });

  it("overallStatus is 'verified' when at least one check passes and none fail", () => {
    const item = buildEvidenceItem({ publishedAt: new Date(NOW - 3_600_000).toISOString() });
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    expect(result.overallStatus).toBe("verified");
  });

  it("'real-provenance' is always decisive (pass/fail, never unverifiable) — every item's provenance is always genuinely known, so overallStatus is 'verified' even when every other check is unverifiable", () => {
    const item = buildEvidenceItem({
      publishedAt: null,
      sourceUrl: null,
      entityRefs: [],
      sourceClass: "market-data",
      provenanceStatus: "LIVE",
    });
    const request = buildResearchRequest({ targetEntities: [] });
    const [result] = verifyEvidence([item], request, NOW);
    const nonProvenanceChecks = Object.entries(result.checks).filter(
      ([check]) => check !== "real-provenance",
    );
    expect(nonProvenanceChecks.every(([, value]) => value === "unverifiable")).toBe(true);
    expect(result.checks["real-provenance"]).toBe("pass");
    expect(result.overallStatus).toBe("verified");
  });

  it("never claims to verify whether the underlying statement is true — only structural checks exist", () => {
    const item = buildEvidenceItem();
    const [result] = verifyEvidence([item], buildResearchRequest(), NOW);
    const checkNames = Object.keys(result.checks);
    expect(checkNames).not.toContain("statement-is-true");
    expect(checkNames).not.toContain("fact-checked");
  });
});
