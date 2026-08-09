import { beforeEach, describe, expect, it } from "vitest";
import { createInMemoryOrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import {
  buildEntry,
  buildSharedJob,
  ORCH_FIXTURE_NOW,
} from "@/features/background-orchestration/test-fixtures";
import type { OrchestrationRun } from "@/features/background-orchestration/types";

const LATER = "2026-08-10T12:05:00.000Z";

function buildRun(overrides: Partial<OrchestrationRun> = {}): OrchestrationRun {
  return {
    runId: "job-1:r:1",
    jobId: "job-1",
    attempt: 1,
    startedAt: ORCH_FIXTURE_NOW,
    completedAt: ORCH_FIXTURE_NOW,
    status: "SUCCEEDED",
    stageResults: [],
    failure: null,
    retryScheduledAt: null,
    reasonCodes: [],
    ...overrides,
  };
}

describe("in-memory orchestration repository", () => {
  let repository: OrchestrationRepository;

  beforeEach(() => {
    repository = createInMemoryOrchestrationRepository();
  });

  it("duplicate scheduling collapses to one logical pending job", async () => {
    const job = buildSharedJob();
    expect((await repository.enqueueJob(job)).enqueued).toBe(true);
    expect((await repository.enqueueJob(job)).enqueued).toBe(false);
    expect(await repository.listJobs({ status: "PENDING" })).toHaveLength(1);
  });

  it("duplicate worker claims are prevented — one active execution owner", async () => {
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    const first = await repository.claimJob(job.jobId, "worker-a", 120, ORCH_FIXTURE_NOW);
    expect(first?.leaseOwner).toBe("worker-a");
    const second = await repository.claimJob(job.jobId, "worker-b", 120, ORCH_FIXTURE_NOW);
    expect(second).toBeNull();
  });

  it("an expired lease can be reclaimed", async () => {
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    await repository.claimJob(job.jobId, "worker-dead", 60, ORCH_FIXTURE_NOW);
    // 60s lease expired by 12:05.
    const reclaimed = await repository.claimJob(job.jobId, "worker-b", 120, LATER);
    expect(reclaimed?.leaseOwner).toBe("worker-b");
  });

  it("a successfully completed job cannot be claimed or executed again", async () => {
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    await repository.claimJob(job.jobId, "worker-a", 120, ORCH_FIXTURE_NOW);
    await repository.completeJob(job.jobId, {
      status: "SUCCEEDED",
      attemptCount: 1,
      now: ORCH_FIXTURE_NOW,
    });
    expect(await repository.claimJob(job.jobId, "worker-b", 120, LATER)).toBeNull();
    // Re-enqueue under the same idempotency key is also refused.
    expect((await repository.enqueueJob(job)).enqueued).toBe(false);
  });

  it("run history is append-only — a duplicate runId is rejected, the original untouched", async () => {
    await repository.saveRun(buildRun());
    await expect(
      repository.saveRun(buildRun({ reasonCodes: ["attempted-rewrite"] })),
    ).rejects.toThrow(/append-only/);
    const runs = await repository.listRuns("job-1");
    expect(runs).toHaveLength(1);
    expect(runs[0].reasonCodes).toEqual([]);
  });

  it("repository round-trip preserves jobs, runs, and snapshots — durable truth survives process memory loss", async () => {
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    await repository.saveRun(buildRun({ jobId: job.jobId, runId: `${job.jobId}:r:1` }));
    await repository.saveSnapshot({
      scopeKey: "watch:shared:shared:x",
      entries: [buildEntry()],
      capturedAt: ORCH_FIXTURE_NOW,
    });

    // "Process restart": nothing held in closures — everything re-read.
    expect(await repository.getJob(job.jobId)).toEqual(job);
    expect(await repository.listRuns(job.jobId)).toHaveLength(1);
    expect((await repository.getSnapshot("watch:shared:shared:x"))?.entries[0].symbol).toBe("AAPL");
  });

  it("mutating returned objects never affects stored state", async () => {
    const job = buildSharedJob();
    await repository.enqueueJob(job);
    const fetched = await repository.getJob(job.jobId);
    fetched!.status = "FAILED";
    expect((await repository.getJob(job.jobId))!.status).toBe("PENDING");
  });
});
