import { describe, expect, it } from "vitest";
import { classifyRecurrence } from "@/features/memory-engine/recurrence";
import {
  buildMemoryRecord,
  buildRecurrencePayload,
  buildPriorFindingPayload,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

const LATER = "2026-01-10T00:00:00.000Z";
const MUCH_LATER = "2027-06-01T00:00:00.000Z"; // past RECURRENCE's 120-day expireAfterDays

describe("classifyRecurrence", () => {
  it("returns null when there is no RECURRENCE-type record at all", () => {
    const prior = buildMemoryRecord({ payload: buildPriorFindingPayload() });
    expect(classifyRecurrence([prior], FIXED_TIMESTAMP)).toBeNull();
  });

  it("reads trend/occurrenceCount/firstSeenAt verbatim off the live RECURRENCE payload", () => {
    const record = buildMemoryRecord({
      type: "RECURRENCE",
      payload: buildRecurrencePayload({
        occurrenceCount: 4,
        trend: "worsening",
        firstSeenAt: FIXED_TIMESTAMP,
      }),
    });
    expect(classifyRecurrence([record], LATER)).toEqual({
      trend: "worsening",
      occurrenceCount: 4,
      firstSeenAt: FIXED_TIMESTAMP,
    });
  });

  it("ignores a SUPERSEDED RECURRENCE record", () => {
    const record = buildMemoryRecord({
      type: "RECURRENCE",
      status: "SUPERSEDED",
      payload: buildRecurrencePayload({ occurrenceCount: 4 }),
    });
    expect(classifyRecurrence([record], LATER)).toBeNull();
  });

  it("ignores a RECURRENCE record that has decayed to EXPIRED", () => {
    const record = buildMemoryRecord({
      type: "RECURRENCE",
      lastObservedAt: FIXED_TIMESTAMP,
      payload: buildRecurrencePayload({ occurrenceCount: 4 }),
    });
    expect(classifyRecurrence([record], MUCH_LATER)).toBeNull();
  });

  it("picks the most recently observed RECURRENCE record when more than one is present", () => {
    const older = buildMemoryRecord({
      id: "r1",
      type: "RECURRENCE",
      lastObservedAt: FIXED_TIMESTAMP,
      payload: buildRecurrencePayload({ occurrenceCount: 2, trend: "new" }),
    });
    const newer = buildMemoryRecord({
      id: "r2",
      type: "RECURRENCE",
      lastObservedAt: LATER,
      payload: buildRecurrencePayload({ occurrenceCount: 5, trend: "recurring" }),
    });
    expect(classifyRecurrence([older, newer], LATER)?.occurrenceCount).toBe(5);
  });
});
