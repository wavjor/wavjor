import { describe, expect, it } from "vitest";
import { buildConflict, classifyConflict } from "@/features/memory-engine/conflict";
import {
  buildExplicitPreferencePayload,
  buildInferredPreferencePayload,
  buildMemoryRecord,
  buildMemoryWriteCandidate,
  buildPriorFindingPayload,
  createSequentialIdGenerator,
} from "@/features/memory-engine/test-fixtures";

describe("classifyConflict", () => {
  it("classifies explicit-vs-inferred when an explicit candidate disagrees with an inferred existing record", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "EXPLICIT_PREFERENCE",
      payload: buildExplicitPreferencePayload({ value: "high" }),
    });
    const existing = buildMemoryRecord({
      type: "INFERRED_PREFERENCE",
      payload: buildInferredPreferencePayload({ value: "low" }),
    });
    expect(classifyConflict(candidate, existing, "ACTIVE")).toBe("explicit-vs-inferred");
  });

  it("classifies explicit-vs-inferred symmetrically (inferred candidate vs explicit existing)", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "INFERRED_PREFERENCE",
      payload: buildInferredPreferencePayload({ value: "low" }),
    });
    const existing = buildMemoryRecord({
      type: "EXPLICIT_PREFERENCE",
      payload: buildExplicitPreferencePayload({ value: "high" }),
    });
    expect(classifyConflict(candidate, existing, "ACTIVE")).toBe("explicit-vs-inferred");
  });

  it("classifies inferred-vs-inferred when both sides are inferred and disagree", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "INFERRED_PREFERENCE",
      payload: buildInferredPreferencePayload({ value: "low" }),
    });
    const existing = buildMemoryRecord({
      type: "INFERRED_PREFERENCE",
      payload: buildInferredPreferencePayload({ value: "high" }),
    });
    expect(classifyConflict(candidate, existing, "ACTIVE")).toBe("inferred-vs-inferred");
  });

  it("classifies stale-vs-fresh-disagreement when the existing record has decayed to STALE", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    });
    const existing = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    expect(classifyConflict(candidate, existing, "STALE")).toBe("stale-vs-fresh-disagreement");
  });

  it("returns null for identical payloads (not a conflict at all)", () => {
    const candidate = buildMemoryWriteCandidate();
    const existing = buildMemoryRecord();
    expect(classifyConflict(candidate, existing, "ACTIVE")).toBeNull();
  });

  it("returns null for an ordinary differing ACTIVE non-preference pair (an everyday SUPERSEDE, not a conflict)", () => {
    const candidate = buildMemoryWriteCandidate({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    });
    const existing = buildMemoryRecord({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    expect(classifyConflict(candidate, existing, "ACTIVE")).toBeNull();
  });
});

describe("buildConflict", () => {
  it("preserves both record ids and never marks either side as the winner", () => {
    const newRecord = buildMemoryRecord({ id: "new-1" });
    const existing = buildMemoryRecord({ id: "existing-1" });
    const conflict = buildConflict(
      newRecord,
      existing,
      "inferred-vs-inferred",
      createSequentialIdGenerator(),
    );

    expect(conflict.recordIds).toContain("new-1");
    expect(conflict.recordIds).toContain("existing-1");
    expect(conflict.resolvedAt).toBeNull();
  });

  it("assigns the correct deterministic resolution rule per kind", () => {
    const newRecord = buildMemoryRecord({ id: "new-1" });
    const existing = buildMemoryRecord({ id: "existing-1" });
    const generateId = createSequentialIdGenerator();

    expect(
      buildConflict(newRecord, existing, "explicit-vs-inferred", generateId).resolutionRule,
    ).toBe("explicit-wins");
    expect(
      buildConflict(newRecord, existing, "inferred-vs-inferred", generateId).resolutionRule,
    ).toBe("most-recent-wins");
    expect(
      buildConflict(newRecord, existing, "stale-vs-fresh-disagreement", generateId).resolutionRule,
    ).toBe("manual-review-required");
  });

  it("produces a deterministic conflict id from the injected generator, not from randomness", () => {
    const newRecord = buildMemoryRecord({ id: "new-1" });
    const existing = buildMemoryRecord({ id: "existing-1" });

    const first = buildConflict(
      newRecord,
      existing,
      "inferred-vs-inferred",
      createSequentialIdGenerator(),
    );
    const second = buildConflict(
      newRecord,
      existing,
      "inferred-vs-inferred",
      createSequentialIdGenerator(),
    );
    expect(first.id).toBe(second.id);
  });

  it("orders recordIds independent of call-site argument order (sorted, order-independent equality)", () => {
    const a = buildMemoryRecord({ id: "aaa" });
    const b = buildMemoryRecord({ id: "zzz" });
    const conflict1 = buildConflict(b, a, "inferred-vs-inferred", createSequentialIdGenerator());
    const conflict2 = buildConflict(a, b, "inferred-vs-inferred", createSequentialIdGenerator());
    expect(conflict1.recordIds).toEqual(conflict2.recordIds);
  });
});
