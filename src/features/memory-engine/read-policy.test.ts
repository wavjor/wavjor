import { describe, expect, it } from "vitest";
import { buildRetrievalResult } from "@/features/memory-engine/read-policy";
import {
  buildMemoryRecord,
  buildRetrievalQuery,
  buildUserPrivateScope,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";
import type { MemoryConflict } from "@/features/memory-engine/types";

describe("buildRetrievalResult — empty result", () => {
  it("returns an empty-but-valid result when nothing matches", () => {
    const query = buildRetrievalQuery();
    const result = buildRetrievalResult(query, [], [], FIXED_TIMESTAMP);
    expect(result.records).toEqual([]);
    expect(result.truncated).toBe(false);
    expect(result.conflicts).toEqual([]);
    expect(result.queryEchoedScope).toEqual(query.scope);
  });

  it("returns an empty result for a structurally invalid scope rather than throwing", () => {
    const query = buildRetrievalQuery({ scope: { kind: "user-private", userId: "" } });
    const result = buildRetrievalResult(query, [buildMemoryRecord()], [], FIXED_TIMESTAMP);
    expect(result.records).toEqual([]);
  });

  it("returns an empty result for a non-positive maxResults rather than throwing", () => {
    const query = buildRetrievalQuery({ maxResults: 0 });
    const result = buildRetrievalResult(query, [buildMemoryRecord()], [], FIXED_TIMESTAMP);
    expect(result.records).toEqual([]);
  });
});

describe("buildRetrievalResult — maxResults bound and truncation", () => {
  it("never returns more than maxResults records", () => {
    const query = buildRetrievalQuery({ maxResults: 2 });
    const records = [
      buildMemoryRecord({ id: "a" }),
      buildMemoryRecord({ id: "b" }),
      buildMemoryRecord({ id: "c" }),
    ];
    const result = buildRetrievalResult(query, records, [], FIXED_TIMESTAMP);
    expect(result.records.length).toBe(2);
  });

  it("sets truncated:true only when more matched than maxResults", () => {
    const query = buildRetrievalQuery({ maxResults: 2 });
    const records = [
      buildMemoryRecord({ id: "a" }),
      buildMemoryRecord({ id: "b" }),
      buildMemoryRecord({ id: "c" }),
    ];
    const truncatedResult = buildRetrievalResult(query, records, [], FIXED_TIMESTAMP);
    expect(truncatedResult.truncated).toBe(true);

    const fullQuery = buildRetrievalQuery({ maxResults: 10 });
    const untruncatedResult = buildRetrievalResult(fullQuery, records, [], FIXED_TIMESTAMP);
    expect(untruncatedResult.truncated).toBe(false);
  });
});

describe("buildRetrievalResult — includeStale", () => {
  // PRIOR_FINDING: staleAfterDays=30, expireAfterDays=90 — 42 days back from
  // FIXED_TIMESTAMP lands genuinely STALE without crossing into EXPIRED.
  const STALE_BUT_NOT_EXPIRED = "2025-11-20T00:00:00.000Z";

  it("excludes STALE records by default", () => {
    const query = buildRetrievalQuery();
    const staleRecord = buildMemoryRecord({
      id: "stale-1",
      type: "PRIOR_FINDING",
      lastObservedAt: STALE_BUT_NOT_EXPIRED,
    });
    const result = buildRetrievalResult(query, [staleRecord], [], FIXED_TIMESTAMP);
    expect(result.records).toEqual([]);
  });

  it("includes STALE records when includeStale is true", () => {
    const query = buildRetrievalQuery({ includeStale: true });
    const staleRecord = buildMemoryRecord({
      id: "stale-1",
      type: "PRIOR_FINDING",
      lastObservedAt: STALE_BUT_NOT_EXPIRED,
    });
    const result = buildRetrievalResult(query, [staleRecord], [], FIXED_TIMESTAMP);
    expect(result.records.map((r) => r.id)).toContain("stale-1");
  });

  it("excludes EXPIRED records even when includeStale is true", () => {
    const query = buildRetrievalQuery({ includeStale: true });
    const expiredRecord = buildMemoryRecord({
      id: "expired-1",
      type: "PRIOR_FINDING",
      lastObservedAt: "2000-01-01T00:00:00.000Z",
    });
    const result = buildRetrievalResult(query, [expiredRecord], [], FIXED_TIMESTAMP);
    expect(result.records).toEqual([]);
  });
});

describe("buildRetrievalResult — conflict surfacing", () => {
  it("includes an unresolved conflict touching a visible record", () => {
    const record = buildMemoryRecord({ id: "conflicted-1", status: "CONFLICTED" });
    const conflict: MemoryConflict = {
      id: "conflict-1",
      subjectKey: record.subjectKey,
      recordIds: ["conflicted-1", "conflicted-2"],
      kind: "inferred-vs-inferred",
      description: "test conflict",
      resolutionRule: "most-recent-wins",
      resolvedAt: null,
    };
    const query = buildRetrievalQuery();
    const result = buildRetrievalResult(query, [record], [conflict], FIXED_TIMESTAMP);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].id).toBe("conflict-1");
  });

  it("omits an already-resolved conflict", () => {
    const record = buildMemoryRecord({ id: "conflicted-1", status: "CONFLICTED" });
    const resolvedConflict: MemoryConflict = {
      id: "conflict-1",
      subjectKey: record.subjectKey,
      recordIds: ["conflicted-1", "conflicted-2"],
      kind: "inferred-vs-inferred",
      description: "test conflict",
      resolutionRule: "most-recent-wins",
      resolvedAt: FIXED_TIMESTAMP,
    };
    const query = buildRetrievalQuery();
    const result = buildRetrievalResult(query, [record], [resolvedConflict], FIXED_TIMESTAMP);
    expect(result.conflicts).toEqual([]);
  });

  it("always surfaces a CONFLICTED record itself regardless of includeStale", () => {
    const record = buildMemoryRecord({
      id: "conflicted-1",
      status: "CONFLICTED",
      lastObservedAt: "2000-01-01T00:00:00.000Z",
    });
    const query = buildRetrievalQuery({ includeStale: false });
    const result = buildRetrievalResult(query, [record], [], FIXED_TIMESTAMP);
    expect(result.records.map((r) => r.id)).toContain("conflicted-1");
  });
});

describe("buildRetrievalResult — scope echo and no cross-user leakage", () => {
  it("echoes the exact query scope back", () => {
    const query = buildRetrievalQuery({ scope: buildUserPrivateScope({ userId: "user-42" }) });
    const result = buildRetrievalResult(query, [], [], FIXED_TIMESTAMP);
    expect(result.queryEchoedScope).toEqual(buildUserPrivateScope({ userId: "user-42" }));
  });

  it("never returns a record belonging to a different user, even if present in the candidate set", () => {
    const query = buildRetrievalQuery({ scope: buildUserPrivateScope({ userId: "user-1" }) });
    const ownRecord = buildMemoryRecord({
      id: "own-1",
      scope: buildUserPrivateScope({ userId: "user-1" }),
    });
    const otherUsersRecord = buildMemoryRecord({
      id: "other-1",
      scope: buildUserPrivateScope({ userId: "user-2" }),
    });
    const result = buildRetrievalResult(query, [ownRecord, otherUsersRecord], [], FIXED_TIMESTAMP);
    expect(result.records.map((r) => r.id)).toEqual(["own-1"]);
  });
});

describe("buildRetrievalResult — determinism", () => {
  it("returns identical results for repeated reads of the same input", () => {
    const query = buildRetrievalQuery({ maxResults: 5 });
    const records = [buildMemoryRecord({ id: "a" }), buildMemoryRecord({ id: "b" })];
    const first = buildRetrievalResult(query, records, [], FIXED_TIMESTAMP);
    const second = buildRetrievalResult(query, records, [], FIXED_TIMESTAMP);
    expect(first).toEqual(second);
  });
});

describe("buildRetrievalResult — type filtering", () => {
  it("only returns records whose type is in query.types when supplied", () => {
    const query = buildRetrievalQuery({ types: ["INFERRED_PREFERENCE"] });
    const inferred = buildMemoryRecord({ id: "inferred-1", type: "INFERRED_PREFERENCE" });
    const dismissal = buildMemoryRecord({
      id: "dismissal-1",
      type: "DISMISSAL",
      payload: { type: "DISMISSAL", findingId: "f1", dismissedSeverityFloor: null },
    });
    const result = buildRetrievalResult(query, [inferred, dismissal], [], FIXED_TIMESTAMP);
    expect(result.records.map((r) => r.id)).toEqual(["inferred-1"]);
  });
});

describe("buildRetrievalResult — related entity/finding filtering", () => {
  it("keeps only records matching a relatedFindingIds filter", () => {
    const query = buildRetrievalQuery({ relatedFindingIds: ["finding-1"] });
    const matching = buildMemoryRecord({ id: "matching-1", relatedFindingIds: ["finding-1"] });
    const nonMatching = buildMemoryRecord({
      id: "non-matching-1",
      relatedFindingIds: ["finding-2"],
    });
    const result = buildRetrievalResult(query, [matching, nonMatching], [], FIXED_TIMESTAMP);
    expect(result.records.map((r) => r.id)).toEqual(["matching-1"]);
  });
});
