import { describe, expect, it } from "vitest";
import {
  buildSharedChange,
  buildUserEvaluationJobs,
  createInMemoryAffinityProvider,
  findAffectedUsers,
} from "@/features/background-orchestration/fanout";
import { detectCheapWatchChange } from "@/features/background-orchestration/cheap-watch";
import {
  buildAffinities,
  buildEntry,
  ORCH_FIXTURE_NEXT_BUCKET,
  ORCH_FIXTURE_NOW,
} from "@/features/background-orchestration/test-fixtures";

function meaningfulOutcome() {
  return detectCheapWatchChange({
    scopeKey: "watch:shared:shared:test",
    previous: {
      scopeKey: "watch:shared:shared:test",
      entries: [buildEntry({ price: 200 })],
      capturedAt: ORCH_FIXTURE_NOW,
    },
    entries: [buildEntry({ price: 206, observedAt: ORCH_FIXTURE_NEXT_BUCKET })],
    evaluatedAt: ORCH_FIXTURE_NEXT_BUCKET,
  });
}

describe("shared-change fanout", () => {
  it("owned and watchlist affinity both match; unrelated users are never targeted", () => {
    const affected = findAffectedUsers(["AAPL"], buildAffinities());
    expect(affected.map((user) => user.userId)).toEqual(["user-owner", "user-watcher"]);
    expect(affected[0].kinds).toEqual(["owned"]);
    expect(affected[1].kinds).toEqual(["watchlist"]);
  });

  it("a shared change fans out to multiple users under ONE shared change identity — truth never refetched per user", () => {
    const outcome = meaningfulOutcome();
    const sharedChange = buildSharedChange(outcome, ORCH_FIXTURE_NEXT_BUCKET);
    expect(sharedChange).not.toBeNull();
    const affected = findAffectedUsers(sharedChange!.symbols, buildAffinities());
    const jobs = buildUserEvaluationJobs({
      sharedChange: sharedChange!,
      outcome,
      affectedUsers: affected,
      evaluatedAt: ORCH_FIXTURE_NEXT_BUCKET,
      priority: 60,
    });
    expect(jobs).toHaveLength(2);
    // Same shared identity across every user's job.
    expect(new Set(jobs.map((job) => job.sharedChangeKey)).size).toBe(1);
    // Personalization stays per-user; the shared truth reference is shared.
    expect(new Set(jobs.map((job) => job.userId)).size).toBe(2);
    expect(jobs.every((job) => job.scopeKind === "user")).toBe(true);
  });

  it("user job ids are deterministic per user+change — duplicate fanout dedupes", () => {
    const outcome = meaningfulOutcome();
    const sharedChange = buildSharedChange(outcome, ORCH_FIXTURE_NEXT_BUCKET)!;
    const affected = findAffectedUsers(sharedChange.symbols, buildAffinities());
    const build = () =>
      buildUserEvaluationJobs({
        sharedChange,
        outcome,
        affectedUsers: affected,
        evaluatedAt: ORCH_FIXTURE_NEXT_BUCKET,
        priority: 60,
      });
    expect(build().map((job) => job.jobId)).toEqual(build().map((job) => job.jobId));
  });

  it("the in-memory affinity provider filters to requested symbols", async () => {
    const provider = createInMemoryAffinityProvider(buildAffinities());
    const rows = await provider.listAffinitiesForSymbols(["aapl"]);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.symbol === "AAPL")).toBe(true);
  });
});
