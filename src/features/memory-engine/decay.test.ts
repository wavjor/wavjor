import { describe, expect, it } from "vitest";
import { applyDecay } from "@/features/memory-engine/decay";
import { getDecayPolicy } from "@/features/memory-engine/taxonomy";
import {
  buildExplicitPreferencePayload,
  buildMemoryRecord,
  buildPriorFindingPayload,
  buildPriorResearchPayload,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 24 * 60 * 60 * 1000).toISOString();
}

describe("applyDecay", () => {
  it("stays ACTIVE well within the stale window", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
      confidence: { score: 80, basis: "single-observation", observationCount: 1 },
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const result = applyDecay(record, addDays(FIXED_TIMESTAMP, 5));
    expect(result.effectiveStatus).toBe("ACTIVE");
    expect(result.effectiveConfidence).toBeLessThan(80);
    expect(result.effectiveConfidence).toBeGreaterThan(0);
  });

  it("becomes STALE once staleAfterDays has elapsed", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const staleAfter = getDecayPolicy("PRIOR_FINDING").staleAfterDays!;
    const result = applyDecay(record, addDays(FIXED_TIMESTAMP, staleAfter));
    expect(result.effectiveStatus).toBe("STALE");
  });

  it("becomes EXPIRED once expireAfterDays has elapsed", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const expireAfter = getDecayPolicy("PRIOR_FINDING").expireAfterDays!;
    const result = applyDecay(record, addDays(FIXED_TIMESTAMP, expireAfter));
    expect(result.effectiveStatus).toBe("EXPIRED");
  });

  it("never decays or goes stale/expired for EXPLICIT_PREFERENCE, no matter how much time passes", () => {
    const record = buildMemoryRecord({
      type: "EXPLICIT_PREFERENCE",
      payload: buildExplicitPreferencePayload(),
      confidence: { score: 90, basis: "explicit-user-statement", observationCount: 1 },
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const result = applyDecay(record, addDays(FIXED_TIMESTAMP, 5000));
    expect(result.effectiveStatus).toBe("ACTIVE");
    expect(result.effectiveConfidence).toBe(90);
  });

  it("PRIOR_RESEARCH respects explicitExpiresAt rather than day-count decay", () => {
    const expiresAt = addDays(FIXED_TIMESTAMP, 1);
    const record = buildMemoryRecord({
      type: "PRIOR_RESEARCH",
      payload: buildPriorResearchPayload(),
      lastObservedAt: FIXED_TIMESTAMP,
      explicitExpiresAt: expiresAt,
    });

    const beforeExpiry = applyDecay(record, addDays(FIXED_TIMESTAMP, 0.5));
    expect(beforeExpiry.effectiveStatus).toBe("ACTIVE");

    const afterExpiry = applyDecay(record, addDays(FIXED_TIMESTAMP, 2));
    expect(afterExpiry.effectiveStatus).toBe("EXPIRED");
  });

  it("terminal statuses (e.g. SUPERSEDED) are never recomputed by decay", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
      status: "SUPERSEDED",
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const result = applyDecay(record, addDays(FIXED_TIMESTAMP, 10000));
    expect(result.effectiveStatus).toBe("SUPERSEDED");
  });

  it("reinforcement resets the decay clock: a record already STALE becomes ACTIVE again once lastObservedAt moves forward", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const staleAfter = getDecayPolicy("PRIOR_FINDING").staleAfterDays!;
    const staleNow = addDays(FIXED_TIMESTAMP, staleAfter + 1);
    expect(applyDecay(record, staleNow).effectiveStatus).toBe("STALE");

    const reinforced = { ...record, lastObservedAt: staleNow };
    const shortlyAfterReinforcement = addDays(staleNow, 1);
    expect(applyDecay(reinforced, shortlyAfterReinforcement).effectiveStatus).toBe("ACTIVE");
  });

  it("produces identical output for the same (record, now) pair every time (deterministic, no wall-clock reads)", () => {
    const record = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const now = addDays(FIXED_TIMESTAMP, 12);
    const first = applyDecay(record, now);
    const second = applyDecay(record, now);
    expect(first).toEqual(second);
  });
});
