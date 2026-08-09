import { describe, expect, it } from "vitest";
import {
  buildSharedCheapWatchJob,
  selectDueJobs,
} from "@/features/background-orchestration/scheduler-policy";
import {
  buildSharedJob,
  ORCH_FIXTURE_NOW,
} from "@/features/background-orchestration/test-fixtures";

describe("scheduler policy", () => {
  it("selects only due PENDING jobs", () => {
    const due = buildSharedJob({ jobId: "a", dueAt: "2026-08-10T11:00:00.000Z" });
    const future = buildSharedJob({ jobId: "b", dueAt: "2026-08-10T13:00:00.000Z" });
    const running = buildSharedJob({
      jobId: "c",
      dueAt: "2026-08-10T11:00:00.000Z",
      status: "RUNNING",
    });
    const selected = selectDueJobs([due, future, running], ORCH_FIXTURE_NOW);
    expect(selected.map((job) => job.jobId)).toEqual(["a"]);
  });

  it("orders high priority before normal priority", () => {
    const normal = buildSharedJob({
      jobId: "normal",
      priority: 50,
      dueAt: "2026-08-10T10:00:00.000Z",
    });
    const high = buildSharedJob({
      jobId: "urgent",
      priority: 90,
      dueAt: "2026-08-10T11:00:00.000Z",
    });
    expect(selectDueJobs([normal, high], ORCH_FIXTURE_NOW).map((job) => job.jobId)).toEqual([
      "urgent",
      "normal",
    ]);
  });

  it("job ordering is stable for equal priority (dueAt, then jobId)", () => {
    const a = buildSharedJob({ jobId: "zz", priority: 50, dueAt: "2026-08-10T10:00:00.000Z" });
    const b = buildSharedJob({ jobId: "aa", priority: 50, dueAt: "2026-08-10T10:00:00.000Z" });
    const c = buildSharedJob({ jobId: "mm", priority: 50, dueAt: "2026-08-10T09:00:00.000Z" });
    expect(selectDueJobs([a, b, c], ORCH_FIXTURE_NOW).map((job) => job.jobId)).toEqual([
      "mm",
      "aa",
      "zz",
    ]);
  });

  it("respects the batch limit — a worker never drains an unbounded queue", () => {
    const jobs = ["a", "b", "c"].map((id) =>
      buildSharedJob({ jobId: id, dueAt: "2026-08-10T10:00:00.000Z" }),
    );
    expect(selectDueJobs(jobs, ORCH_FIXTURE_NOW, 2)).toHaveLength(2);
  });

  it("fails closed on invalid schedule input — no garbage job is ever minted", () => {
    expect(buildSharedCheapWatchJob({ symbols: [], evaluatedAt: ORCH_FIXTURE_NOW })).toBeNull();
    expect(buildSharedCheapWatchJob({ symbols: ["AAPL"], evaluatedAt: "garbage" })).toBeNull();
  });
});
