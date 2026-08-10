import { describe, expect, it } from "vitest";
import { checkMemoryForReusableResearch } from "@/features/research-engine/memory-reuse";
import {
  buildMemoryRecord,
  buildPriorResearchPayload,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

const LATER = "2026-01-15T00:00:00.000Z";
const MUCH_LATER = "2030-01-01T00:00:00.000Z"; // PRIOR_RESEARCH decay is inert (no half-life/expireAfterDays) unless explicitExpiresAt is set

describe("checkMemoryForReusableResearch", () => {
  it("declines when there is no matching PRIOR_RESEARCH memory at all", () => {
    const decision = checkMemoryForReusableResearch("fp-1", [], FIXED_TIMESTAMP);
    expect(decision.reuse).toBe(false);
  });

  it("declines when a record exists but for a different cacheFingerprint", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_RESEARCH",
      payload: buildPriorResearchPayload({ cacheFingerprint: "fp-other" }),
    });
    expect(checkMemoryForReusableResearch("fp-1", [record], FIXED_TIMESTAMP).reuse).toBe(false);
  });

  it("reuses a live, fresh PRIOR_RESEARCH record matching the fingerprint", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_RESEARCH",
      payload: buildPriorResearchPayload({
        cacheFingerprint: "fp-1",
        questionFingerprint: "q-1",
        lastStatus: "SUFFICIENT",
      }),
    });
    const decision = checkMemoryForReusableResearch("fp-1", [record], FIXED_TIMESTAMP);
    expect(decision).toEqual({
      reuse: true,
      recordId: record.id,
      cacheFingerprint: "fp-1",
      questionFingerprint: "q-1",
      lastStatus: "SUFFICIENT",
    });
  });

  it("declines a SUPERSEDED prior-research record — a newer observation exists and this module can't fetch it", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_RESEARCH",
      status: "SUPERSEDED",
      payload: buildPriorResearchPayload({ cacheFingerprint: "fp-1" }),
    });
    const decision = checkMemoryForReusableResearch("fp-1", [record], FIXED_TIMESTAMP);
    expect(decision.reuse).toBe(false);
  });

  it("declines a record whose explicit expiry has already passed — freshness validation, not blind trust", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_RESEARCH",
      payload: buildPriorResearchPayload({ cacheFingerprint: "fp-1" }),
      explicitExpiresAt: LATER,
    });
    const decision = checkMemoryForReusableResearch("fp-1", [record], MUCH_LATER);
    expect(decision).toEqual({ reuse: false, reason: expect.stringContaining("expired") });
  });

  it("still reuses when the explicit expiry is in the future", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_RESEARCH",
      payload: buildPriorResearchPayload({ cacheFingerprint: "fp-1" }),
      explicitExpiresAt: MUCH_LATER,
    });
    expect(checkMemoryForReusableResearch("fp-1", [record], LATER).reuse).toBe(true);
  });

  it("picks the freshest match when multiple live records share the same fingerprint", () => {
    const older = buildMemoryRecord({
      id: "r1",
      type: "PRIOR_RESEARCH",
      lastObservedAt: FIXED_TIMESTAMP,
      payload: buildPriorResearchPayload({ cacheFingerprint: "fp-1", lastStatus: "INSUFFICIENT" }),
    });
    const newer = buildMemoryRecord({
      id: "r2",
      type: "PRIOR_RESEARCH",
      lastObservedAt: LATER,
      payload: buildPriorResearchPayload({ cacheFingerprint: "fp-1", lastStatus: "SUFFICIENT" }),
    });
    const decision = checkMemoryForReusableResearch("fp-1", [older, newer], LATER);
    expect(decision.reuse).toBe(true);
    expect(decision.reuse && decision.lastStatus).toBe("SUFFICIENT");
  });
});
