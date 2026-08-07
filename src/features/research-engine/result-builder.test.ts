import { describe, expect, it } from "vitest";
import {
  buildFailedResearchResult,
  buildResearchResult,
  computeResearchConfidence,
} from "@/features/research-engine/result-builder";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { buildEvidenceItem, buildResearchRequest } from "@/features/research-engine/test-fixtures";

describe("computeResearchConfidence", () => {
  it("is INSUFFICIENT for zero evidence", () => {
    expect(computeResearchConfidence([]).tier).toBe("INSUFFICIENT");
  });

  it("is LOW for a single secondary item", () => {
    const tier = computeResearchConfidence([buildEvidenceItem({ sourceTier: "secondary" })]).tier;
    expect(tier).toBe("LOW");
  });

  it("is MODERATE for two items even with no primary source", () => {
    const evidence = [
      buildEvidenceItem({ sourceTier: "secondary" }),
      buildEvidenceItem({ sourceTier: "secondary" }),
    ];
    expect(computeResearchConfidence(evidence).tier).toBe("MODERATE");
  });

  it("stays MODERATE (not HIGH) for three items with zero primary sources", () => {
    const evidence = [
      buildEvidenceItem({ sourceTier: "secondary" }),
      buildEvidenceItem({ sourceTier: "secondary" }),
      buildEvidenceItem({ sourceTier: "secondary" }),
    ];
    expect(computeResearchConfidence(evidence).tier).toBe("MODERATE");
  });

  it("is HIGH for three-plus items including at least one primary source", () => {
    const evidence = [
      buildEvidenceItem({ sourceTier: "primary" }),
      buildEvidenceItem({ sourceTier: "secondary" }),
      buildEvidenceItem({ sourceTier: "secondary" }),
    ];
    expect(computeResearchConfidence(evidence).tier).toBe("HIGH");
  });

  it("reports factors as real counts, never estimated", () => {
    const evidence = [
      buildEvidenceItem({ sourceTier: "primary", directness: "direct" }),
      buildEvidenceItem({ sourceTier: "secondary", directness: "indirect" }),
    ];
    const { factors } = computeResearchConfidence(evidence);
    expect(factors).toEqual({ evidenceCount: 2, primaryEvidenceCount: 1, directEvidenceCount: 1 });
  });
});

describe("buildResearchResult", () => {
  it("returns INSUFFICIENT_EVIDENCE for zero evidence", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const result = buildResearchResult({
      plan,
      evidence: [],
      budgetExhausted: false,
      durationMs: 10,
    });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.sourceCount).toBe(0);
    expect(result.supportingEvidenceIds).toEqual([]);
  });

  it("returns COMPLETED when every required evidence type is covered and budget wasn't exhausted", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const evidence = [buildEvidenceItem({ evidenceType: "news" })];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 10 });
    expect(result.status).toBe("COMPLETED");
    expect(result.missingEvidenceTypes).toEqual([]);
  });

  it("returns PARTIAL when a required evidence type is not covered", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ missingEvidenceTypes: ["news", "macro"] }),
    );
    const evidence = [buildEvidenceItem({ evidenceType: "news" })];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 10 });
    expect(result.status).toBe("PARTIAL");
    expect(result.missingEvidenceTypes).toEqual(["macro"]);
  });

  it("returns PARTIAL when the budget was exhausted, even if every type is covered", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const evidence = [buildEvidenceItem({ evidenceType: "news" })];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: true, durationMs: 10 });
    expect(result.status).toBe("PARTIAL");
  });

  it("supportingEvidenceIds always traces back to the real collected evidence ids", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const evidence = [
      buildEvidenceItem({ evidenceId: "e-1" }),
      buildEvidenceItem({ evidenceId: "e-2" }),
    ];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 10 });
    expect(result.supportingEvidenceIds).toEqual(["e-1", "e-2"]);
  });

  it("evidenceSummary is deterministic template text, never AI prose, and reflects the real count", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ researchQuestion: "Why did NVDA move today?" }),
    );
    const evidence = [buildEvidenceItem(), buildEvidenceItem()];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 10 });
    expect(result.evidenceSummary).toContain("2 evidence items");
    expect(result.evidenceSummary).toContain("Why did NVDA move today?");
  });

  it("costMetadata reflects the plan's real cost class and the real evidence count", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumCostClass: "STANDARD" }));
    const evidence = [buildEvidenceItem(), buildEvidenceItem()];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 42 });
    expect(result.costMetadata).toEqual({
      costClass: "STANDARD",
      sourcesCollected: 2,
      durationMs: 42,
    });
  });

  it("carries the plan's own expiresAt/cacheFingerprint straight through", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const result = buildResearchResult({
      plan,
      evidence: [],
      budgetExhausted: false,
      durationMs: 1,
    });
    expect(result.expiresAt).toBe(plan.expiresAt);
    expect(result.cacheFingerprint).toBe(plan.cacheFingerprint);
  });
});

describe("buildResearchResult — Phase 2B evidentiary/provenance awareness", () => {
  it("excludes non-evidentiary (MOCK/FALLBACK) evidence from supportingEvidenceIds and status", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const mock = buildEvidenceItem({ evidenceType: "news", provenanceStatus: "MOCK" });
    const result = buildResearchResult({
      plan,
      evidence: [mock],
      budgetExhausted: false,
      durationMs: 5,
    });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.supportingEvidenceIds).toEqual([]);
    expect(result.sourceCount).toBe(0);
  });

  it("only mock/fallback evidence collected -> INSUFFICIENT_EVIDENCE, never silently promoted", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const evidence = [
      buildEvidenceItem({ provenanceStatus: "MOCK" }),
      buildEvidenceItem({ provenanceStatus: "FALLBACK" }),
      buildEvidenceItem({ provenanceStatus: "ILLUSTRATIVE" }),
    ];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 5 });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.confidence.tier).toBe("INSUFFICIENT");
  });

  it("mixed real + mock evidence: only the real item supports the result", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const real = buildEvidenceItem({
      evidenceId: "real",
      evidenceType: "news",
      provenanceStatus: "LIVE",
    });
    const mock = buildEvidenceItem({
      evidenceId: "mock",
      evidenceType: "news",
      provenanceStatus: "MOCK",
    });
    const result = buildResearchResult({
      plan,
      evidence: [real, mock],
      budgetExhausted: false,
      durationMs: 5,
    });
    expect(result.supportingEvidenceIds).toEqual(["real"]);
    expect(result.sourceCount).toBe(1);
    expect(result.status).toBe("COMPLETED");
  });

  it("costMetadata.sourcesCollected stays the RAW count even when some evidence is non-evidentiary", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const evidence = [
      buildEvidenceItem({ provenanceStatus: "LIVE" }),
      buildEvidenceItem({ provenanceStatus: "MOCK" }),
    ];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 5 });
    expect(result.costMetadata.sourcesCollected).toBe(2);
    expect(result.sourceCount).toBe(1);
  });

  it("excludes an evidentiary item whose verification explicitly failed", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const item = buildEvidenceItem({ evidenceId: "failed-verify", provenanceStatus: "LIVE" });
    const verificationResults = [
      {
        evidenceId: "failed-verify",
        checks: { "real-provenance": "pass" as const },
        overallStatus: "failed" as const,
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [item],
      budgetExhausted: false,
      durationMs: 5,
      verificationResults,
    });
    expect(result.supportingEvidenceIds).toEqual([]);
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("keeps an evidentiary item whose verification is merely 'unverified' (not failed)", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const item = buildEvidenceItem({
      evidenceId: "unverified-item",
      evidenceType: "news",
      provenanceStatus: "LIVE",
    });
    const verificationResults = [
      { evidenceId: "unverified-item", checks: {}, overallStatus: "unverified" as const },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [item],
      budgetExhausted: false,
      durationMs: 5,
      verificationResults,
    });
    expect(result.supportingEvidenceIds).toEqual(["unverified-item"]);
    expect(result.status).toBe("COMPLETED");
  });

  it("independentSourceCount defaults to the evidentiary item count when no families are supplied (Phase 2A identity behavior)", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const evidence = [buildEvidenceItem(), buildEvidenceItem()];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 5 });
    expect(result.independentSourceCount).toBe(2);
  });

  it("independentSourceCount reflects deduplicated families, not raw evidentiary count", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const a = buildEvidenceItem({ evidenceId: "a" });
    const b = buildEvidenceItem({ evidenceId: "b" });
    const families = [
      {
        familyId: "family:a",
        canonicalEvidenceId: "a",
        memberEvidenceIds: ["a", "b"],
        reason: "identical-fingerprint" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [a, b],
      budgetExhausted: false,
      durationMs: 5,
      families,
    });
    expect(result.independentSourceCount).toBe(1);
    // Both items still individually support the result — dedup narrows the
    // independence COUNT, it never removes a real item from supportingEvidenceIds.
    expect(result.supportingEvidenceIds.sort()).toEqual(["a", "b"]);
  });

  it("evidenceSummary honestly names how many non-evidentiary items were excluded", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const evidence = [
      buildEvidenceItem({ provenanceStatus: "LIVE" }),
      buildEvidenceItem({ provenanceStatus: "MOCK" }),
    ];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 5 });
    expect(result.evidenceSummary).toContain("1 non-evidentiary item");
  });
});

describe("buildResearchResult — Phase 4B.1 evidence/evidenceFamilies wiring", () => {
  it("evidence contains the real supporting evidence items, not just their ids", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const a = buildEvidenceItem({ evidenceId: "a" });
    const b = buildEvidenceItem({ evidenceId: "b" });
    const result = buildResearchResult({
      plan,
      evidence: [a, b],
      budgetExhausted: false,
      durationMs: 5,
    });
    expect(result.evidence).toEqual([a, b]);
  });

  it("evidence excludes non-evidentiary items, mirroring supportingEvidenceIds exactly", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const real = buildEvidenceItem({
      evidenceId: "real",
      evidenceType: "news",
      provenanceStatus: "LIVE",
    });
    const mock = buildEvidenceItem({
      evidenceId: "mock",
      evidenceType: "news",
      provenanceStatus: "MOCK",
    });
    const result = buildResearchResult({
      plan,
      evidence: [real, mock],
      budgetExhausted: false,
      durationMs: 5,
    });
    expect(result.evidence).toEqual([real]);
    expect(result.evidence.map((item) => item.evidenceId)).toEqual(result.supportingEvidenceIds);
  });

  it("evidenceFamilies carries the real, caller-supplied EvidenceFamily[] through unchanged", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const a = buildEvidenceItem({ evidenceId: "a" });
    const b = buildEvidenceItem({ evidenceId: "b" });
    const families = [
      {
        familyId: "family:a",
        canonicalEvidenceId: "a",
        memberEvidenceIds: ["a", "b"],
        reason: "identical-fingerprint" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [a, b],
      budgetExhausted: false,
      durationMs: 5,
      families,
    });
    expect(result.evidenceFamilies).toEqual(families);
  });

  it("evidence and evidenceFamilies are both [] when nothing collected is evidentiary (INSUFFICIENT_EVIDENCE)", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const mock = buildEvidenceItem({ provenanceStatus: "MOCK" });
    const families = [
      {
        familyId: "family:mock",
        canonicalEvidenceId: mock.evidenceId,
        memberEvidenceIds: [mock.evidenceId],
        reason: "single-item-family" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: false,
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [mock],
      budgetExhausted: false,
      durationMs: 5,
      families,
    });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.evidence).toEqual([]);
    expect(result.evidenceFamilies).toEqual([]);
  });

  it("does not mutate the input evidence/families arrays or the items inside them", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const a = buildEvidenceItem({ evidenceId: "a" });
    const families = [
      {
        familyId: "family:a",
        canonicalEvidenceId: "a",
        memberEvidenceIds: ["a"],
        reason: "single-item-family" as const,
        canonicalSelectionReason: "test",
        contributesIndependentSource: true,
      },
    ];
    const evidence = [a];
    const evidenceSnapshot = JSON.parse(JSON.stringify(evidence));
    const familiesSnapshot = JSON.parse(JSON.stringify(families));
    buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 5, families });
    expect(evidence).toEqual(evidenceSnapshot);
    expect(families).toEqual(familiesSnapshot);
  });
});

describe("buildFailedResearchResult", () => {
  it("always returns status FAILED with zero evidence and an INSUFFICIENT confidence", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const result = buildFailedResearchResult({ plan, reason: "Budget exhausted.", durationMs: 0 });
    expect(result.status).toBe("FAILED");
    expect(result.sourceCount).toBe(0);
    expect(result.independentSourceCount).toBe(0);
    expect(result.supportingEvidenceIds).toEqual([]);
    expect(result.evidence).toEqual([]);
    expect(result.evidenceFamilies).toEqual([]);
    expect(result.confidence.tier).toBe("INSUFFICIENT");
    expect(result.failureMetadata).toEqual({ reason: "Budget exhausted." });
  });

  it("never throws — is itself a plain object builder", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    expect(() => buildFailedResearchResult({ plan, reason: "x", durationMs: 0 })).not.toThrow();
  });

  it("carries the Phase 2C.2 fields with honest empty/insufficient defaults", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const result = buildFailedResearchResult({ plan, reason: "x", durationMs: 0 });
    expect(result.contradictions).toEqual([]);
    expect(result.hypotheses).toEqual([]);
    expect(result.hypothesisSummary).toEqual({ kind: "insufficient-evidence" });
  });
});

describe("buildResearchResult — Phase 2C.2 backward compatibility", () => {
  it("every existing Phase 2A/2B/2C.1 call shape (no contradictions/hypotheses) still compiles and behaves identically", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const evidence = [buildEvidenceItem({ evidenceType: "news" })];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 10 });
    expect(result.status).toBe("COMPLETED");
    expect(result.contradictions).toEqual([]);
    expect(result.hypotheses).toEqual([]);
    expect(result.hypothesisSummary).toEqual({ kind: "insufficient-evidence" });
  });

  it("status logic (COMPLETED/PARTIAL/INSUFFICIENT_EVIDENCE) is unchanged when no contradictions are supplied", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ missingEvidenceTypes: ["news", "macro"] }),
    );
    const evidence = [buildEvidenceItem({ evidenceType: "news" })];
    const result = buildResearchResult({ plan, evidence, budgetExhausted: false, durationMs: 10 });
    expect(result.status).toBe("PARTIAL");
  });
});

describe("buildResearchResult — Phase 2C.2 CONFLICTING_EVIDENCE", () => {
  it("returns CONFLICTING_EVIDENCE when a real contradiction exists between two items both treated as support", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const a = buildEvidenceItem({ evidenceId: "a", provenanceStatus: "LIVE" });
    const b = buildEvidenceItem({ evidenceId: "b", provenanceStatus: "LIVE" });
    const contradictions = [
      {
        contradictionId: "c1",
        kind: "direct" as const,
        evidenceIds: ["a", "b"] as [string, string],
        description: "x",
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [a, b],
      budgetExhausted: false,
      durationMs: 10,
      contradictions,
    });
    expect(result.status).toBe("CONFLICTING_EVIDENCE");
    expect(result.contradictions).toEqual(contradictions);
  });

  it("does NOT flag CONFLICTING_EVIDENCE when a contradiction references an item excluded from support (MOCK)", () => {
    const plan = buildResearchPlan(buildResearchRequest({ missingEvidenceTypes: ["news"] }));
    const real = buildEvidenceItem({
      evidenceId: "real",
      evidenceType: "news",
      provenanceStatus: "LIVE",
    });
    const mock = buildEvidenceItem({
      evidenceId: "mock",
      evidenceType: "news",
      provenanceStatus: "MOCK",
    });
    const contradictions = [
      {
        contradictionId: "c1",
        kind: "direct" as const,
        evidenceIds: ["real", "mock"] as [string, string],
        description: "x",
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [real, mock],
      budgetExhausted: false,
      durationMs: 10,
      contradictions,
    });
    expect(result.status).not.toBe("CONFLICTING_EVIDENCE");
    expect(result.status).toBe("COMPLETED");
  });

  it("CONFLICTING_EVIDENCE takes precedence over PARTIAL", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ missingEvidenceTypes: ["news", "macro"] }),
    );
    const a = buildEvidenceItem({
      evidenceId: "a",
      evidenceType: "news",
      provenanceStatus: "LIVE",
    });
    const b = buildEvidenceItem({
      evidenceId: "b",
      evidenceType: "news",
      provenanceStatus: "LIVE",
    });
    const contradictions = [
      {
        contradictionId: "c1",
        kind: "direct" as const,
        evidenceIds: ["a", "b"] as [string, string],
        description: "x",
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [a, b],
      budgetExhausted: false,
      durationMs: 10,
      contradictions,
    });
    expect(result.status).toBe("CONFLICTING_EVIDENCE");
  });

  it("INSUFFICIENT_EVIDENCE still takes precedence over a contradiction when there is no real support at all", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const a = buildEvidenceItem({ evidenceId: "a", provenanceStatus: "MOCK" });
    const b = buildEvidenceItem({ evidenceId: "b", provenanceStatus: "MOCK" });
    const contradictions = [
      {
        contradictionId: "c1",
        kind: "direct" as const,
        evidenceIds: ["a", "b"] as [string, string],
        description: "x",
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [a, b],
      budgetExhausted: false,
      durationMs: 10,
      contradictions,
    });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
  });
});

describe("buildResearchResult — Phase 2C.2 hypothesis enrichment", () => {
  it("passes hypotheses straight through and computes hypothesisSummary via the Intelligence Brain's own summarizeHypotheses", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const hypotheses = [
      {
        hypothesisId: "h1",
        findingId: plan.requestId,
        statement: "test",
        supportingEvidenceIds: ["a"],
        conflictingEvidenceIds: [],
        missingEvidenceTypes: [],
        confidence: 90,
        status: "SUPPORTED" as const,
        requiresResearch: false,
        category: "earnings-related-event" as const,
        provenance: { ruleId: "test", generatedAt: new Date().toISOString() },
      },
    ];
    const result = buildResearchResult({
      plan,
      evidence: [],
      budgetExhausted: false,
      durationMs: 10,
      hypotheses,
    });
    expect(result.hypotheses).toEqual(hypotheses);
    expect(result.hypothesisSummary).toEqual({ kind: "strongly-supported", hypothesisId: "h1" });
  });

  it("hypothesisSummary is 'insufficient-evidence' when hypotheses is empty or omitted", () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const result = buildResearchResult({
      plan,
      evidence: [],
      budgetExhausted: false,
      durationMs: 10,
    });
    expect(result.hypothesisSummary).toEqual({ kind: "insufficient-evidence" });
  });
});
