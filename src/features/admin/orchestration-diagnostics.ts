import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { OrchestrationFailureClassification } from "@/features/background-orchestration/types";

const RECENT_RUNS_WINDOW = 200; // bounded read, same discipline as background-orchestration/repository.ts

export type RecentOrchestrationFailure = {
  runId: string;
  jobId: string;
  completedAt: string;
  reasonCode: string;
  classification: OrchestrationFailureClassification;
};

export type OrchestrationDiagnostics = {
  /** `null` when there is no run history at all (a brand-new/never-run environment), never fabricated. */
  lastRunAt: string | null;
  last24h: { succeeded: number; failed: number; skipped: number };
  jobBacklog: { pending: number; running: number };
  recentFailures: RecentOrchestrationFailure[];
};

const EMPTY_DIAGNOSTICS: OrchestrationDiagnostics = {
  lastRunAt: null,
  last24h: { succeeded: 0, failed: 0, skipped: 0 },
  jobBacklog: { pending: 0, running: 0 },
  recentFailures: [],
};

/**
 * Internal Admin/Diagnostics V1 (Phase 15) — the one place staff can see
 * whether the background orchestration pipeline (pg_cron -> pg_net ->
 * `/api/internal/orchestration/run`) is actually running, not just assume
 * it is because nothing paged anyone. Read-only, service-role (same access
 * pattern as `admin/data.ts`); a query failure degrades to the honest
 * all-zero/empty shape below, never a fabricated "healthy" status.
 */
export async function getOrchestrationDiagnostics(): Promise<OrchestrationDiagnostics> {
  try {
    const supabase = createAdminClient();
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [{ data: recentRuns }, { count: pendingCount }, { count: runningCount }] = await Promise.all([
      supabase
        .from("orchestration_runs")
        .select("run_id, job_id, status, completed_at, payload")
        .order("completed_at", { ascending: false })
        .limit(RECENT_RUNS_WINDOW),
      supabase.from("orchestration_jobs").select("job_id", { count: "exact", head: true }).eq("status", "PENDING"),
      supabase.from("orchestration_jobs").select("job_id", { count: "exact", head: true }).eq("status", "RUNNING"),
    ]);

    const runs = recentRuns ?? [];
    const lastRunAt = runs[0]?.completed_at ?? null;

    const last24h = { succeeded: 0, failed: 0, skipped: 0 };
    const recentFailures: RecentOrchestrationFailure[] = [];
    for (const run of runs) {
      if (run.completed_at >= since24h) {
        if (run.status === "SUCCEEDED") last24h.succeeded += 1;
        else if (run.status === "FAILED") last24h.failed += 1;
        else if (run.status === "SKIPPED") last24h.skipped += 1;
      }
      if (run.status === "FAILED" && recentFailures.length < 10) {
        const payload = run.payload as { failure?: { reasonCode?: string; classification?: string } } | null;
        recentFailures.push({
          runId: run.run_id,
          jobId: run.job_id,
          completedAt: run.completed_at,
          reasonCode: payload?.failure?.reasonCode ?? "UNKNOWN",
          classification: (payload?.failure?.classification as OrchestrationFailureClassification) ?? "UNKNOWN",
        });
      }
    }

    return {
      lastRunAt,
      last24h,
      jobBacklog: { pending: pendingCount ?? 0, running: runningCount ?? 0 },
      recentFailures,
    };
  } catch (error) {
    console.error(
      "[admin/orchestration-diagnostics] reading pipeline diagnostics failed — degrading to empty/unknown",
      error,
    );
    return EMPTY_DIAGNOSTICS;
  }
}
