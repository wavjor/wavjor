import { describe, expect, it } from "vitest";
import {
  buildPeriodicUserEvaluationJob,
  buildSharedCheapWatchJob,
  PERIODIC_USER_EVALUATION_PRIORITY,
  selectDueJobs,
  USER_BOOTSTRAP_PRIORITY,
} from "@/features/background-orchestration/scheduler-policy";
import { BASE_PRIORITY } from "@/features/background-orchestration/priority";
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

describe("buildPeriodicUserEvaluationJob (Always-On Fix V1)", () => {
  it("builds a real USER_EVALUATION job with triggerReason PERIODIC and no shared change", () => {
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: ["aapl", "MSFT"],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    expect(job).not.toBeNull();
    expect(job?.jobType).toBe("USER_EVALUATION");
    expect(job?.scopeKind).toBe("user");
    expect(job?.userId).toBe("user-1");
    expect(job?.triggerReason).toBe("PERIODIC");
    expect(job?.sharedChangeKey).toBeNull();
    expect(job?.symbols).toEqual(["AAPL", "MSFT"]); // normalized
    expect(job?.status).toBe("PENDING");
  });

  it("empty symbols is valid — a user with nothing tracked yet still gets a real heartbeat check", () => {
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: [],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    expect(job).not.toBeNull();
    expect(job?.symbols).toEqual([]);
  });

  it("defaults to the lowest user-context priority — below bootstrap, above nothing else user-scoped", () => {
    const job = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: [],
      evaluatedAt: ORCH_FIXTURE_NOW,
    });
    expect(job?.priority).toBe(PERIODIC_USER_EVALUATION_PRIORITY);
    expect(PERIODIC_USER_EVALUATION_PRIORITY).toBeLessThan(USER_BOOTSTRAP_PRIORITY);
    // Any real change-driven fanout job outranks a routine heartbeat tick.
    expect(PERIODIC_USER_EVALUATION_PRIORITY).toBeLessThan(BASE_PRIORITY.MINOR_CHANGE);
    expect(PERIODIC_USER_EVALUATION_PRIORITY).toBeGreaterThan(BASE_PRIORITY.NO_CHANGE);
  });

  it("fails closed on unparseable time — no key, no job", () => {
    expect(
      buildPeriodicUserEvaluationJob({ userId: "user-1", symbols: [], evaluatedAt: "garbage" }),
    ).toBeNull();
  });

  it("two periodic ticks in the same 10-minute window for the same user produce the same job id", () => {
    const a = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: [],
      evaluatedAt: "2026-08-10T12:00:00.000Z",
    });
    const b = buildPeriodicUserEvaluationJob({
      userId: "user-1",
      symbols: [],
      evaluatedAt: "2026-08-10T12:09:00.000Z",
    });
    expect(a?.jobId).toBe(b?.jobId);
  });
});
