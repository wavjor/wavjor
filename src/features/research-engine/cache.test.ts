import { beforeEach, describe, expect, it } from "vitest";
import {
  clearResearchCache,
  getCachedResult,
  setCachedResult,
} from "@/features/research-engine/cache";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { buildResearchRequest, buildEvidenceItem } from "@/features/research-engine/test-fixtures";
import { buildResearchResult } from "@/features/research-engine/result-builder";

function sampleResult() {
  const plan = buildResearchPlan(buildResearchRequest());
  return buildResearchResult({
    plan,
    evidence: [buildEvidenceItem()],
    budgetExhausted: false,
    durationMs: 5,
  });
}

describe("research cache", () => {
  beforeEach(() => {
    clearResearchCache();
  });

  it("returns null for a fingerprint that was never cached", () => {
    expect(getCachedResult("never-set")).toBeNull();
  });

  it("returns a cached result within its TTL", () => {
    const result = sampleResult();
    setCachedResult("fp-1", result, 60_000);
    expect(getCachedResult("fp-1")).toEqual(result);
  });

  it("returns null once the TTL has elapsed, and evicts the entry", () => {
    const result = sampleResult();
    setCachedResult("fp-2", result, -1);
    expect(getCachedResult("fp-2")).toBeNull();
    // Evicted, not just skipped — setting a fresh (valid) entry under the same key must work cleanly.
    setCachedResult("fp-2", result, 60_000);
    expect(getCachedResult("fp-2")).toEqual(result);
  });

  it("keeps distinct fingerprints fully independent", () => {
    const resultA = sampleResult();
    const resultB = sampleResult();
    setCachedResult("fp-a", resultA, 60_000);
    setCachedResult("fp-b", resultB, 60_000);
    expect(getCachedResult("fp-a")).toEqual(resultA);
    expect(getCachedResult("fp-b")).toEqual(resultB);
  });

  it("clearResearchCache empties every entry", () => {
    setCachedResult("fp-1", sampleResult(), 60_000);
    setCachedResult("fp-2", sampleResult(), 60_000);
    clearResearchCache();
    expect(getCachedResult("fp-1")).toBeNull();
    expect(getCachedResult("fp-2")).toBeNull();
  });
});
