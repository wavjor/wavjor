import { describe, expect, it } from "vitest";
import { buildMemoryContext, compressMemoryContext } from "@/features/memory-engine/context";
import {
  buildMemoryRecord,
  buildPriorFindingPayload,
  buildPriorResearchPayload,
  buildRecurrencePayload,
  buildUserPrivateScope,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";
import type { MemoryRetrievalResult } from "@/features/memory-engine/types";

function buildRetrieval(overrides: Partial<MemoryRetrievalResult> = {}): MemoryRetrievalResult {
  return {
    records: [],
    truncated: false,
    conflicts: [],
    retrievedAt: FIXED_TIMESTAMP,
    queryEchoedScope: buildUserPrivateScope(),
    ...overrides,
  };
}

describe("buildMemoryContext", () => {
  it("groups records by subjectKey into one entry per subject", () => {
    const records = [
      buildMemoryRecord({ id: "r1", subjectKey: "subject-a", lastObservedAt: FIXED_TIMESTAMP }),
      buildMemoryRecord({
        id: "r2",
        subjectKey: "subject-a",
        lastObservedAt: "2026-02-01T00:00:00.000Z",
      }),
      buildMemoryRecord({ id: "r3", subjectKey: "subject-b" }),
    ];
    const context = buildMemoryContext(buildRetrieval({ records }), "2026-02-01T00:00:00.000Z");
    expect(context.entries).toHaveLength(2);
  });

  it("the representative entry for a subject is the most recently observed record", () => {
    const older = buildMemoryRecord({
      id: "r1",
      subjectKey: "s",
      lastObservedAt: FIXED_TIMESTAMP,
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const newer = buildMemoryRecord({
      id: "r2",
      subjectKey: "s",
      lastObservedAt: "2026-02-01T00:00:00.000Z",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    });
    const context = buildMemoryContext(
      buildRetrieval({ records: [older, newer] }),
      "2026-02-01T00:00:00.000Z",
    );
    expect(context.entries[0].payload).toEqual(buildPriorFindingPayload({ direction: "positive" }));
  });

  it("attaches recurrence + suppression metadata derived from the subject's own RECURRENCE record", () => {
    const record = buildMemoryRecord({
      subjectKey: "s",
      type: "RECURRENCE",
      payload: buildRecurrencePayload({ occurrenceCount: 3, trend: "recurring" }),
    });
    const context = buildMemoryContext(buildRetrieval({ records: [record] }), FIXED_TIMESTAMP);
    expect(context.entries[0].recurrence).toEqual({
      trend: "recurring",
      occurrenceCount: 3,
      firstSeenAt: FIXED_TIMESTAMP,
    });
    expect(context.entries[0].suppression.level).toBeGreaterThan(0);
  });

  it("preserves conflicts and echoes the scope/retrievedAt from the retrieval result", () => {
    const scope = buildUserPrivateScope({ userId: "user-1" });
    const conflict = {
      id: "c1",
      subjectKey: "s",
      recordIds: ["r1", "r2"] as [string, string],
      kind: "inferred-vs-inferred" as const,
      description: "test",
      resolutionRule: "most-recent-wins" as const,
      resolvedAt: null,
    };
    const context = buildMemoryContext(
      buildRetrieval({
        queryEchoedScope: scope,
        conflicts: [conflict],
        retrievedAt: "2026-03-01T00:00:00.000Z",
      }),
      FIXED_TIMESTAMP,
    );
    expect(context.scope).toEqual(scope);
    expect(context.conflicts).toEqual([conflict]);
    expect(context.retrievedAt).toBe("2026-03-01T00:00:00.000Z");
  });

  it("an empty retrieval produces an empty, valid context", () => {
    const context = buildMemoryContext(buildRetrieval(), FIXED_TIMESTAMP);
    expect(context.entries).toEqual([]);
  });
});

describe("compressMemoryContext", () => {
  it("produces a deterministic sentence for a recurring subject with occurrenceCount > 1", () => {
    const record = buildMemoryRecord({
      subjectKey: "s",
      type: "RECURRENCE",
      payload: buildRecurrencePayload({ occurrenceCount: 3, trend: "recurring" }),
    });
    const context = buildMemoryContext(buildRetrieval({ records: [record] }), FIXED_TIMESTAMP);
    const compressed = compressMemoryContext(context);
    expect(compressed.facts).toEqual([
      { subjectKey: "s", text: "This has appeared 3 times recently (recurring)." },
    ]);
  });

  it("produces a fact for prior research", () => {
    const record = buildMemoryRecord({
      subjectKey: "s",
      type: "PRIOR_RESEARCH",
      payload: buildPriorResearchPayload(),
    });
    const context = buildMemoryContext(buildRetrieval({ records: [record] }), FIXED_TIMESTAMP);
    expect(compressMemoryContext(context).facts).toEqual([
      { subjectKey: "s", text: "Related research already exists." },
    ]);
  });

  it("never includes a SUPERSEDED/ARCHIVED/etc. entry, and never exceeds maxFacts", () => {
    const records = Array.from({ length: 8 }, (_, i) =>
      buildMemoryRecord({
        id: `r${i}`,
        subjectKey: `subject-${i}`,
        type: "RECURRENCE",
        payload: buildRecurrencePayload({ occurrenceCount: 2, trend: "recurring" }),
      }),
    );
    const superseded = buildMemoryRecord({
      id: "superseded",
      subjectKey: "subject-superseded",
      status: "SUPERSEDED",
      type: "RECURRENCE",
      payload: buildRecurrencePayload({ occurrenceCount: 5, trend: "recurring" }),
    });
    const context = buildMemoryContext(
      buildRetrieval({ records: [...records, superseded] }),
      FIXED_TIMESTAMP,
    );
    const compressed = compressMemoryContext(context, 3);
    expect(compressed.facts).toHaveLength(3);
    expect(compressed.facts.every((f) => f.subjectKey !== "subject-superseded")).toBe(true);
  });

  it("silent memory types (e.g. a single, non-recurring PRIOR_FINDING) never produce a fact", () => {
    const record = buildMemoryRecord({
      subjectKey: "s",
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload(),
    });
    const context = buildMemoryContext(buildRetrieval({ records: [record] }), FIXED_TIMESTAMP);
    expect(compressMemoryContext(context).facts).toEqual([]);
  });
});
