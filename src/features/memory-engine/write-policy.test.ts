import { describe, expect, it } from "vitest";
import { decideWrite } from "@/features/memory-engine/write-policy";
import {
  buildExplicitPreferencePayload,
  buildInferredPreferencePayload,
  buildMemoryRecord,
  buildMemoryWriteCandidate,
  buildPriorFindingPayload,
  buildRecurrencePayload,
  buildUserPrivateScope,
  createSequentialIdGenerator,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

function ctx() {
  return { now: FIXED_TIMESTAMP, generateId: createSequentialIdGenerator() };
}

describe("decideWrite — CREATE", () => {
  it("creates a new record when nothing exists for the subject", () => {
    const candidate = buildMemoryWriteCandidate();
    const decision = decideWrite(candidate, [], ctx());
    expect(decision.action).toBe("CREATE");
    if (decision.action === "CREATE") {
      expect(decision.record.status).toBe("ACTIVE");
      expect(decision.record.subjectKey).toBe(candidate.subjectKey);
      expect(decision.record.supersedes).toBeNull();
    }
  });
});

describe("decideWrite — REINFORCE", () => {
  it("reinforces an exact-duplicate ACTIVE record instead of creating a new row", () => {
    const candidate = buildMemoryWriteCandidate();
    const existing = buildMemoryRecord({
      id: "existing-1",
      status: "ACTIVE",
      confidence: { score: 50, basis: "single-observation", observationCount: 1 },
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("REINFORCE");
    if (decision.action === "REINFORCE") {
      expect(decision.targetId).toBe("existing-1");
      expect(decision.confidence.observationCount).toBe(2);
      expect(decision.confidence.score).toBeGreaterThan(50);
      expect(decision.confidence.basis).toBe("repeated-observation");
    }
  });

  it("always reinforces RECURRENCE in place, even though occurrenceCount differs (a counter, not a fixed fact)", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "RECURRENCE",
      payload: buildRecurrencePayload({ occurrenceCount: 2, trend: "worsening" }),
    });
    const existing = buildMemoryRecord({
      id: "recurrence-1",
      type: "RECURRENCE",
      status: "ACTIVE",
      payload: buildRecurrencePayload({ occurrenceCount: 1, trend: "new" }),
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("REINFORCE");
    if (decision.action === "REINFORCE") {
      expect(decision.targetId).toBe("recurrence-1");
      expect(decision.updatedPayload).toEqual(candidate.payload);
    }
  });

  it("reinforcing resets lastObservedAt to now", () => {
    const candidate = buildMemoryWriteCandidate();
    const existing = buildMemoryRecord({ id: "existing-1", status: "STALE" });
    const now = "2026-02-01T00:00:00.000Z";
    const decision = decideWrite(candidate, [existing], {
      now,
      generateId: createSequentialIdGenerator(),
    });
    expect(decision.action).toBe("REINFORCE");
    if (decision.action === "REINFORCE") {
      expect(decision.lastObservedAt).toBe(now);
    }
  });
});

describe("decideWrite — SUPERSEDE", () => {
  it("supersedes an ordinary differing PRIOR_FINDING", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    });
    const existing = buildMemoryRecord({
      id: "existing-1",
      type: "PRIOR_FINDING",
      status: "ACTIVE",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("SUPERSEDE");
    if (decision.action === "SUPERSEDE") {
      expect(decision.targetId).toBe("existing-1");
      expect(decision.record.supersedes).toBe("existing-1");
      expect(decision.record.status).toBe("ACTIVE");
    }
  });

  it("explicit preference outranks and supersedes an existing inferred preference", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "EXPLICIT_PREFERENCE",
      payload: buildExplicitPreferencePayload({ value: "high" }),
      confidence: { score: 100, basis: "explicit-user-statement", observationCount: 1 },
    });
    const existing = buildMemoryRecord({
      id: "inferred-1",
      type: "INFERRED_PREFERENCE",
      status: "ACTIVE",
      payload: buildInferredPreferencePayload({ value: "low" }),
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("SUPERSEDE");
    if (decision.action === "SUPERSEDE") {
      expect(decision.targetId).toBe("inferred-1");
      expect(decision.record.type).toBe("EXPLICIT_PREFERENCE");
    }
  });

  it("a restated explicit preference supersedes the prior explicit preference (most recent explicit wins)", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "EXPLICIT_PREFERENCE",
      payload: buildExplicitPreferencePayload({ value: "medium" }),
      confidence: { score: 100, basis: "explicit-user-statement", observationCount: 1 },
    });
    const existing = buildMemoryRecord({
      id: "explicit-1",
      type: "EXPLICIT_PREFERENCE",
      status: "ACTIVE",
      payload: buildExplicitPreferencePayload({ value: "high" }),
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("SUPERSEDE");
  });
});

describe("decideWrite — CONFLICT", () => {
  it("produces a CONFLICT for two disagreeing ACTIVE inferred preferences, preserving both", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "INFERRED_PREFERENCE",
      payload: buildInferredPreferencePayload({ value: "low" }),
      confidence: { score: 60, basis: "single-observation", observationCount: 1 },
    });
    const existing = buildMemoryRecord({
      id: "inferred-1",
      type: "INFERRED_PREFERENCE",
      status: "ACTIVE",
      payload: buildInferredPreferencePayload({ value: "high" }),
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("CONFLICT");
    if (decision.action === "CONFLICT") {
      expect(decision.targetId).toBe("inferred-1");
      expect(decision.record.status).toBe("CONFLICTED");
      expect(decision.conflict.kind).toBe("inferred-vs-inferred");
      expect(decision.conflict.recordIds).toContain("inferred-1");
      expect(decision.conflict.recordIds).toContain(decision.record.id);
    }
  });
});

describe("decideWrite — REJECT", () => {
  it("rejects a low-confidence inferred preference outright", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "INFERRED_PREFERENCE",
      confidence: { score: 10, basis: "single-observation", observationCount: 1 },
    });
    const decision = decideWrite(candidate, [], ctx());
    expect(decision.action).toBe("REJECT");
  });

  it("rejects an inferred candidate that contradicts an active explicit preference", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "INFERRED_PREFERENCE",
      payload: buildInferredPreferencePayload({ value: "low" }),
      confidence: { score: 80, basis: "single-observation", observationCount: 1 },
    });
    const existing = buildMemoryRecord({
      id: "explicit-1",
      type: "EXPLICIT_PREFERENCE",
      status: "ACTIVE",
      payload: buildExplicitPreferencePayload({ value: "high" }),
    });
    const decision = decideWrite(candidate, [existing], ctx());
    expect(decision.action).toBe("REJECT");
  });
});

describe("decideWrite — user-scope isolation", () => {
  it("ignores an identically-keyed record that belongs to a different user, treating the subject as brand new", () => {
    const candidate = buildMemoryWriteCandidate({
      scope: buildUserPrivateScope({ userId: "user-1" }),
    });
    const otherUsersRecord = buildMemoryRecord({
      status: "ACTIVE",
      scope: buildUserPrivateScope({ userId: "user-2" }),
    });
    const decision = decideWrite(candidate, [otherUsersRecord], ctx());
    expect(decision.action).toBe("CREATE");
  });
});
