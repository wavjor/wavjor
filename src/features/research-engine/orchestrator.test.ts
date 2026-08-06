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
