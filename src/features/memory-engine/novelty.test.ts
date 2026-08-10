import { describe, expect, it } from "vitest";
import { classifyNovelty } from "@/features/memory-engine/novelty";
import {
  buildMemoryRecord,
  buildPriorFindingPayload,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

const LATER = "2026-01-15T00:00:00.000Z";
const MUCH_LATER = "2027-06-01T00:00:00.000Z"; // far enough past PRIOR_FINDING's 90-day expireAfterDays

describe("classifyNovelty", () => {
  it("NEW: a candidate with zero prior records", () => {
    expect(
      classifyNovelty(
        { subjectKey: "s", payload: buildPriorFindingPayload() },
        [],
        FIXED_TIMESTAMP,
      ),
    ).toBe("NEW");
  });

  it("RECURRING: candidate payload matches the live prior record exactly", () => {
    const prior = buildMemoryRecord({
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const candidate = {
      subjectKey: "s",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    };
    expect(classifyNovelty(candidate, [prior], LATER)).toBe("RECURRING");
  });

  it("CHANGED: candidate payload differs from the live prior record", () => {
    const prior = buildMemoryRecord({
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const candidate = {
      subjectKey: "s",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    };
    expect(classifyNovelty(candidate, [prior], LATER)).toBe("CHANGED");
  });

  it("RESOLVED: candidate is null but a live prior record exists", () => {
    const prior = buildMemoryRecord({ payload: buildPriorFindingPayload() });
    expect(classifyNovelty(null, [prior], LATER)).toBe("RESOLVED");
  });

  it("UNKNOWN: candidate is null and there is no live prior record either", () => {
    expect(classifyNovelty(null, [], FIXED_TIMESTAMP)).toBe("UNKNOWN");
  });

  it("UNKNOWN: a candidate exists but every prior record has decayed to EXPIRED", () => {
    const prior = buildMemoryRecord({
      payload: buildPriorFindingPayload(),
      lastObservedAt: FIXED_TIMESTAMP,
    });
    const candidate = { subjectKey: "s", payload: buildPriorFindingPayload() };
    // PRIOR_FINDING's decay policy expires after 90 days — MUCH_LATER is well past that.
    expect(classifyNovelty(candidate, [prior], MUCH_LATER)).toBe("UNKNOWN");
  });

  it("SUPERSEDED/ARCHIVED/DELETED prior records are never treated as live", () => {
    const superseded = buildMemoryRecord({
      status: "SUPERSEDED",
      payload: buildPriorFindingPayload(),
    });
    const candidate = { subjectKey: "s", payload: buildPriorFindingPayload() };
    // No live record survives filtering, but priorRecords is non-empty — UNKNOWN, not NEW or RECURRING.
    expect(classifyNovelty(candidate, [superseded], LATER)).toBe("UNKNOWN");
  });

  it("CONFLICTED counts as live — still comparable", () => {
    const conflicted = buildMemoryRecord({
      status: "CONFLICTED",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const candidate = {
      subjectKey: "s",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    };
    expect(classifyNovelty(candidate, [conflicted], LATER)).toBe("RECURRING");
  });

  it("picks the most recently observed live record when multiple exist", () => {
    const older = buildMemoryRecord({
      id: "r1",
      lastObservedAt: FIXED_TIMESTAMP,
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const newer = buildMemoryRecord({
      id: "r2",
      lastObservedAt: LATER,
      payload: buildPriorFindingPayload({ direction: "positive" }),
    });
    const candidate = {
      subjectKey: "s",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    };
    expect(classifyNovelty(candidate, [older, newer], LATER)).toBe("RECURRING");
  });
});
