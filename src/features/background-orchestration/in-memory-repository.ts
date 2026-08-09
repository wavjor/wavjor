import type {
  CheapWatchSnapshot,
  OrchestrationJob,
  OrchestrationJobStatus,
  OrchestrationRun,
} from "@/features/background-orchestration/types";

/**
 * The storage boundary for orchestration state — same interface-first
 * pattern as the signal/radar engines. Serverless correctness lives HERE,
 * not in process memory:
 *
 * - `enqueueJob` is IDEMPOTENT: a job whose id already exists (any status)
 *   is never enqueued again — the same logical work in the same bucket is
 *   one row forever, so a completed (SUCCEEDED/FAILED) job can never be
 *   silently re-run under the same identity.
 * - `claimJob` is the atomic lease gate: only a PENDING job — or a RUNNING
 *   one whose lease has expired (abandoned worker) — can be claimed; the
 *   claim sets RUNNING + owner + lease in one operation, so two racing
 *   workers can never both hold the same job.
 * - `saveRun` is APPEND-ONLY: a duplicate runId is rejected, never
 *   overwritten — run history is immutable.
 */
export interface OrchestrationRepository {
  getJob(jobId: string): Promise<OrchestrationJob | null>;
  /** Bounded listing (max 500) — filter by status and/or dueBefore. */
  listJobs(filter?: {
    status?: OrchestrationJobStatus;
    dueBefore?: string;
  }): Promise<OrchestrationJob[]>;
  enqueueJob(job: OrchestrationJob): Promise<{ enqueued: boolean }>;
  claimJob(
    jobId: string,
    workerId: string,
    leaseSeconds: number,
    now: string,
  ): Promise<OrchestrationJob | null>;
  /** Terminal/requeue transition for a claimed job — clears the lease. */
  completeJob(
    jobId: string,
    patch: { status: OrchestrationJobStatus; attemptCount: number; dueAt?: string; now: string },
  ): Promise<void>;
  saveRun(run: OrchestrationRun): Promise<void>;
  listRuns(jobId: string): Promise<OrchestrationRun[]>;
  getSnapshot(scopeKey: string): Promise<CheapWatchSnapshot | null>;
  saveSnapshot(snapshot: CheapWatchSnapshot): Promise<void>;
  /** Test-only reset — never called from production code. */
  clear(): Promise<void>;
}

const MAX_BOUNDED_ROWS = 500;

/** In-process store for deterministic tests — deep-copies on read AND write, so stored state (including run history) is physically unreachable for mutation. */
export function createInMemoryOrchestrationRepository(): OrchestrationRepository {
  const jobs = new Map<string, OrchestrationJob>();
  const runs = new Map<string, OrchestrationRun[]>();
  const snapshots = new Map<string, CheapWatchSnapshot>();

  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return {
    async getJob(jobId) {
      const job = jobs.get(jobId);
      return job ? clone(job) : null;
    },

    async listJobs(filter) {
      const dueBeforeMs = filter?.dueBefore ? Date.parse(filter.dueBefore) : null;
      return Array.from(jobs.values())
        .filter((job) => {
          if (filter?.status && job.status !== filter.status) return false;
          if (dueBeforeMs !== null && !Number.isNaN(dueBeforeMs)) {
            if (Date.parse(job.dueAt) > dueBeforeMs) return false;
          }
          return true;
        })
        .sort((a, b) => a.jobId.localeCompare(b.jobId))
        .slice(0, MAX_BOUNDED_ROWS)
        .map(clone);
    },

    async enqueueJob(job) {
      if (jobs.has(job.jobId)) return { enqueued: false };
      jobs.set(job.jobId, clone(job));
      return { enqueued: true };
    },

    async claimJob(jobId, workerId, leaseSeconds, now) {
      const job = jobs.get(jobId);
      if (!job) return null;
      const nowMs = Date.parse(now);
      if (Number.isNaN(nowMs)) return null;
      const leaseExpired =
        job.status === "RUNNING" &&
        job.leaseExpiresAt !== null &&
        Date.parse(job.leaseExpiresAt) < nowMs;
      if (job.status !== "PENDING" && !leaseExpired) return null;

      const claimed: OrchestrationJob = {
        ...job,
        status: "RUNNING",
        leaseOwner: workerId,
        leaseExpiresAt: new Date(nowMs + leaseSeconds * 1000).toISOString(),
        updatedAt: now,
      };
      jobs.set(jobId, claimed);
      return clone(claimed);
    },

    async completeJob(jobId, patch) {
      const job = jobs.get(jobId);
      if (!job) return;
      jobs.set(jobId, {
        ...job,
        status: patch.status,
        attemptCount: patch.attemptCount,
        dueAt: patch.dueAt ?? job.dueAt,
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: patch.now,
      });
    },

    async saveRun(run) {
      const existing = runs.get(run.jobId) ?? [];
      if (existing.some((stored) => stored.runId === run.runId)) {
        throw new Error(
          `saveRun: run ${run.runId} already exists — run history is append-only and immutable.`,
        );
      }
      existing.push(clone(run));
      runs.set(run.jobId, existing);
    },

    async listRuns(jobId) {
      return (runs.get(jobId) ?? []).map(clone);
    },

    async getSnapshot(scopeKey) {
      const snapshot = snapshots.get(scopeKey);
      return snapshot ? clone(snapshot) : null;
    },

    async saveSnapshot(snapshot) {
      snapshots.set(snapshot.scopeKey, clone(snapshot));
    },

    async clear() {
      jobs.clear();
      runs.clear();
      snapshots.clear();
    },
  };
}
