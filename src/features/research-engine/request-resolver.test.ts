import { describe, expect, it } from "vitest";
import { resolveResearchRequestForFinding } from "@/features/research-engine/request-resolver";
import { buildResearchRequest } from "@/features/research-engine/test-fixtures";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { BrainOutput, ResearchRequest } from "@/features/intelligence-engine/brain/types";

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

function buildContext(brain: BrainOutput | null): WavjorIntelligenceContext {
  return { stories: [], signals: [], generatedAt: new Date().toISOString(), brain };
}

describe("resolveResearchRequestForFinding — Phase 2C.3: server-side re-resolution, never a client-supplied ResearchRequest", () => {
  it("returns the real ResearchRequest the Brain already produced for a real findingId", () => {
    const request = buildResearchRequest({ findingId: "real-finding" });
    const context = buildContext(buildBrainOutput([request]));

    expect(resolveResearchRequestForFinding(context, "real-finding")).toEqual(request);
  });

  it("returns null for a findingId the current Brain run never produced — a client can never conjure a request by guessing/forging an id", () => {
    const request = buildResearchRequest({ findingId: "real-finding" });
    const context = buildContext(buildBrainOutput([request]));

    expect(resolveResearchRequestForFinding(context, "forged-finding-id")).toBeNull();
    expect(resolveResearchRequestForFinding(context, "")).toBeNull();
    expect(resolveResearchRequestForFinding(context, "__proto__")).toBeNull();
  });

  it("returns null when the Brain didn't run at all (brain: null) — never falls back to a fabricated request", () => {
    const context = buildContext(null);
    expect(resolveResearchRequestForFinding(context, "any-finding")).toBeNull();
  });

  it("is a pure lookup into the supplied context only — the SAME findingId resolves to two different contexts' own real requests, never a value smuggled in from elsewhere", () => {
    const requestA = buildResearchRequest({
      findingId: "shared-id",
      researchQuestion: "Question from context A",
    });
    const requestB = buildResearchRequest({
      findingId: "shared-id",
      researchQuestion: "Question from context B",
    });
    const contextA = buildContext(buildBrainOutput([requestA]));
    const contextB = buildContext(buildBrainOutput([requestB]));

    expect(resolveResearchRequestForFinding(contextA, "shared-id")?.researchQuestion).toBe(
      "Question from context A",
    );
    expect(resolveResearchRequestForFinding(contextB, "shared-id")?.researchQuestion).toBe(
      "Question from context B",
    );
  });

  it("never returns a request whose researchRequired is anything other than what the Brain itself decided — this function does not recompute eligibility", () => {
    const notRequired = buildResearchRequest({
      findingId: "not-required",
      researchRequired: false,
    });
    const context = buildContext(buildBrainOutput([notRequired]));

    const resolved = resolveResearchRequestForFinding(context, "not-required");
    expect(resolved).not.toBeNull();
    expect(resolved!.researchRequired).toBe(false);
  });
});
