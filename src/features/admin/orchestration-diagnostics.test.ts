import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/admin";
import { getOrchestrationDiagnostics } from "@/features/admin/orchestration-diagnostics";

function mockClient(opts: {
  runs?: {
    run_id: string;
    job_id: string;
    status: "SUCCEEDED" | "FAILED" | "SKIPPED";
    completed_at: string;
    payload: unknown;
  }[];
  pendingCount?: number;
  runningCount?: number;
  throwOnRuns?: boolean;
}) {
  return {
    from(table: string) {
      if (opts.throwOnRuns) throw new Error("boom");
      if (table === "orchestration_runs") {
        return {
          select() {
            return this;
          },
          order() {
            return this;
          },
          limit() {
            return Promise.resolve({ data: opts.runs ?? [] });
          },
        };
      }
      if (table === "orchestration_jobs") {
        return {
          select(_cols: string, params?: { count?: string; head?: boolean }) {
            return {
              eq(_col: string, status: string) {
                const count = status === "PENDING" ? (opts.pendingCount ?? 0) : (opts.runningCount ?? 0);
                return Promise.resolve({ count: params?.count ? count : null });
              },
            };
          },
        };
      }
      throw new Error(`unexpected table: ${table}`);
    }, // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

describe("getOrchestrationDiagnostics", () => {
  it("summarizes recent runs, backlog, and failures", async () => {
    const now = Date.now();
    const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();
    vi.mocked(createAdminClient).mockReturnValue(
      mockClient({
        runs: [
          { run_id: "r1", job_id: "j1", status: "SUCCEEDED", completed_at: iso(5), payload: {} },
          { run_id: "r2", job_id: "j2", status: "FAILED", completed_at: iso(10), payload: { failure: { reasonCode: "TIMEOUT", classification: "RETRYABLE" } } },
          { run_id: "r3", job_id: "j3", status: "SKIPPED", completed_at: iso(20), payload: {} },
          // Outside the 24h window -- must not count toward last24h.
          { run_id: "r4", job_id: "j4", status: "SUCCEEDED", completed_at: iso(60 * 25), payload: {} },
        ],
        pendingCount: 3,
        runningCount: 1,
      }),
    );

    const result = await getOrchestrationDiagnostics();

    expect(result.lastRunAt).toBe(iso(5));
    expect(result.last24h).toEqual({ succeeded: 1, failed: 1, skipped: 1 });
    expect(result.jobBacklog).toEqual({ pending: 3, running: 1 });
    expect(result.recentFailures).toEqual([
      { runId: "r2", jobId: "j2", completedAt: iso(10), reasonCode: "TIMEOUT", classification: "RETRYABLE" },
    ]);
  });

  it("degrades to the honest empty shape when there is no run history", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ runs: [] }));

    const result = await getOrchestrationDiagnostics();

    expect(result.lastRunAt).toBeNull();
    expect(result.last24h).toEqual({ succeeded: 0, failed: 0, skipped: 0 });
    expect(result.recentFailures).toEqual([]);
  });

  it("degrades to the honest empty shape on a query failure, never throwing", async () => {
    vi.mocked(createAdminClient).mockReturnValue(mockClient({ throwOnRuns: true }));

    const result = await getOrchestrationDiagnostics();

    expect(result.lastRunAt).toBeNull();
    expect(result.last24h).toEqual({ succeeded: 0, failed: 0, skipped: 0 });
    expect(result.jobBacklog).toEqual({ pending: 0, running: 0 });
  });
});
