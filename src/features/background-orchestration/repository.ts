import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { OrchestrationRepository } from "@/features/background-orchestration/in-memory-repository";
import type { AffinityProvider } from "@/features/background-orchestration/fanout";
import { normalizeSymbols } from "@/features/background-orchestration/idempotency";
import type {
  CheapWatchSnapshot,
  OrchestrationJob,
  OrchestrationRun,
  UserAssetAffinity,
} from "@/features/background-orchestration/types";

/**
 * Supabase-backed `OrchestrationRepository` + `AffinityProvider` — see the
 * migration `20260810010000_background_orchestration.sql`. All access is
 * service-role (orchestration state is internal engine coordination; RLS
 * default-denies every client role). Never constructs its own clients.
 *
 * Concurrency: `claimJob` is TWO sequential single-statement conditional
 * UPDATEs (claim PENDING, else claim expired-lease RUNNING) — each is
 * atomic in Postgres, so two racing serverless workers can never both
 * receive the job. Deliberately not one OR-filter update: PostgREST's
 * filter grammar makes composite OR conditions with timestamp literals
 * fragile, and two atomic attempts are equally race-safe.
 */

type JobRow = Database["public"]["Tables"]["orchestration_jobs"]["Row"];

type JobDefinition = Pick<
  OrchestrationJob,
  "idempotencyKey" | "symbols" | "reasonCodes" | "sharedChangeKey" | "triggerReason"
>;

const MAX_BOUNDED_ROWS = 500;

function rowToJob(row: JobRow): OrchestrationJob {
  const definition = row.definition as JobDefinition;
  return {
    jobId: row.job_id,
    idempotencyKey: definition.idempotencyKey,
    jobType: row.job_type,
    scopeKind: row.scope_kind as OrchestrationJob["scopeKind"],
    userId: row.user_id,
    symbols: definition.symbols,
    priority: row.priority,
    reasonCodes: definition.reasonCodes,
    sharedChangeKey: definition.sharedChangeKey,
    ...(definition.triggerReason ? { triggerReason: definition.triggerReason } : {}),
    dueAt: row.due_at,
    status: row.status,
    attemptCount: row.attempt_count,
    leaseOwner: row.lease_owner,
    leaseExpiresAt: row.lease_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createSupabaseOrchestrationRepository(clients: {
  adminClient: SupabaseClient<Database>;
}): OrchestrationRepository {
  const { adminClient } = clients;

  return {
    async getJob(jobId) {
      const { data, error } = await adminClient
        .from("orchestration_jobs")
        .select("*")
        .eq("job_id", jobId)
        .maybeSingle();
      if (error) throw new Error(`orchestration_jobs getJob failed: ${error.message}`);
      return data ? rowToJob(data) : null;
    },

    async listJobs(filter) {
      let query = adminClient.from("orchestration_jobs").select("*");
      if (filter?.status) query = query.eq("status", filter.status);
      if (filter?.dueBefore) query = query.lte("due_at", filter.dueBefore);
      const { data, error } = await query
        .order("job_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`orchestration_jobs listJobs failed: ${error.message}`);
      return (data ?? []).map(rowToJob);
    },

    async enqueueJob(job) {
      const definition: JobDefinition = {
        idempotencyKey: job.idempotencyKey,
        symbols: job.symbols,
        reasonCodes: job.reasonCodes,
        sharedChangeKey: job.sharedChangeKey,
        ...(job.triggerReason ? { triggerReason: job.triggerReason } : {}),
      };
      // ignoreDuplicates: an existing row (ANY status) wins — the same
      // logical work is never re-enqueued, so a SUCCEEDED/FAILED job under
      // the same idempotency key can never be silently re-run.
      const { data, error } = await adminClient
        .from("orchestration_jobs")
        .upsert(
          {
            job_id: job.jobId,
            job_type: job.jobType,
            scope_kind: job.scopeKind,
            user_id: job.userId,
            status: job.status,
            priority: job.priority,
            due_at: job.dueAt,
            attempt_count: job.attemptCount,
            lease_owner: job.leaseOwner,
            lease_expires_at: job.leaseExpiresAt,
            definition,
            created_at: job.createdAt,
            updated_at: job.updatedAt,
          },
          { onConflict: "job_id", ignoreDuplicates: true },
        )
        .select("job_id");
      if (error) throw new Error(`orchestration_jobs enqueueJob failed: ${error.message}`);
      return { enqueued: (data ?? []).length > 0 };
    },

    async claimJob(jobId, workerId, leaseSeconds, now) {
      const nowMs = Date.parse(now);
      if (Number.isNaN(nowMs)) return null;
      const leasePatch = {
        status: "RUNNING" as const,
        lease_owner: workerId,
        lease_expires_at: new Date(nowMs + leaseSeconds * 1000).toISOString(),
        updated_at: now,
      };

      // Attempt 1: atomic claim of a PENDING job.
      const pending = await adminClient
        .from("orchestration_jobs")
        .update(leasePatch)
        .eq("job_id", jobId)
        .eq("status", "PENDING")
        .select("*");
      if (pending.error) {
        throw new Error(`orchestration_jobs claimJob failed: ${pending.error.message}`);
      }
      if ((pending.data ?? []).length > 0) return rowToJob(pending.data![0]);

      // Attempt 2: atomic reclaim of a RUNNING job whose lease expired
      // (abandoned worker).
      const expired = await adminClient
        .from("orchestration_jobs")
        .update(leasePatch)
        .eq("job_id", jobId)
        .eq("status", "RUNNING")
        .lt("lease_expires_at", now)
        .select("*");
      if (expired.error) {
        throw new Error(`orchestration_jobs claimJob failed: ${expired.error.message}`);
      }
      if ((expired.data ?? []).length > 0) return rowToJob(expired.data![0]);
      return null;
    },

    async completeJob(jobId, patch) {
      const { error } = await adminClient
        .from("orchestration_jobs")
        .update({
          status: patch.status,
          attempt_count: patch.attemptCount,
          ...(patch.dueAt ? { due_at: patch.dueAt } : {}),
          lease_owner: null,
          lease_expires_at: null,
          updated_at: patch.now,
        })
        .eq("job_id", jobId);
      if (error) throw new Error(`orchestration_jobs completeJob failed: ${error.message}`);
    },

    async saveRun(run: OrchestrationRun) {
      // Plain insert, never upsert: a duplicate run_id must FAIL, not
      // overwrite — append-only run history at the database boundary.
      const { error } = await adminClient.from("orchestration_runs").insert({
        run_id: run.runId,
        job_id: run.jobId,
        status: run.status,
        started_at: run.startedAt,
        completed_at: run.completedAt,
        payload: run,
      });
      if (error) throw new Error(`orchestration_runs saveRun failed: ${error.message}`);
    },

    async listRuns(jobId) {
      const { data, error } = await adminClient
        .from("orchestration_runs")
        .select("payload")
        .eq("job_id", jobId)
        .order("started_at", { ascending: true })
        .order("run_id", { ascending: true })
        .limit(MAX_BOUNDED_ROWS);
      if (error) throw new Error(`orchestration_runs listRuns failed: ${error.message}`);
      return (data ?? []).map((row) => row.payload as OrchestrationRun);
    },

    async getSnapshot(scopeKey) {
      const { data, error } = await adminClient
        .from("cheap_watch_snapshots")
        .select("payload")
        .eq("scope_key", scopeKey)
        .maybeSingle();
      if (error) throw new Error(`cheap_watch_snapshots getSnapshot failed: ${error.message}`);
      return data ? (data.payload as CheapWatchSnapshot) : null;
    },

    async saveSnapshot(snapshot) {
      const { error } = await adminClient.from("cheap_watch_snapshots").upsert(
        {
          scope_key: snapshot.scopeKey,
          captured_at: snapshot.capturedAt,
          payload: snapshot,
          updated_at: snapshot.capturedAt,
        },
        { onConflict: "scope_key" },
      );
      if (error) throw new Error(`cheap_watch_snapshots saveSnapshot failed: ${error.message}`);
    },

    async clear() {
      throw new Error(
        "clear() is test-only (in-memory-repository.ts) and is not supported by the Supabase-backed repository.",
      );
    },
  };
}

/**
 * Symbol→users affinity from the EXISTING watchlist/portfolio tables
 * (read-only; the orchestration migration adds the symbol-first indexes
 * this needs at scale). Holdings resolve to users through their portfolio
 * in a second bounded query — no relationship metadata is assumed in the
 * hand-maintained Database types.
 */
export function createSupabaseAffinityProvider(clients: {
  adminClient: SupabaseClient<Database>;
}): AffinityProvider {
  const { adminClient } = clients;
  return {
    async listAffinitiesForSymbols(symbols) {
      const wanted = normalizeSymbols(symbols);
      if (wanted.length === 0) return [];
      const affinities: UserAssetAffinity[] = [];

      const watchlist = await adminClient
        .from("watchlist_items")
        .select("user_id,symbol")
        .in("symbol", wanted)
        .limit(MAX_BOUNDED_ROWS);
      if (watchlist.error) {
        throw new Error(`watchlist affinity query failed: ${watchlist.error.message}`);
      }
      for (const row of watchlist.data ?? []) {
        affinities.push({ userId: row.user_id, symbol: row.symbol, kind: "watchlist" });
      }

      const holdings = await adminClient
        .from("portfolio_holdings")
        .select("portfolio_id,symbol")
        .in("symbol", wanted)
        .limit(MAX_BOUNDED_ROWS);
      if (holdings.error) {
        throw new Error(`holdings affinity query failed: ${holdings.error.message}`);
      }
      const portfolioIds = Array.from(
        new Set((holdings.data ?? []).map((row) => row.portfolio_id)),
      );
      if (portfolioIds.length > 0) {
        const portfolios = await adminClient
          .from("portfolios")
          .select("id,user_id")
          .in("id", portfolioIds)
          .limit(MAX_BOUNDED_ROWS);
        if (portfolios.error) {
          throw new Error(`portfolio affinity query failed: ${portfolios.error.message}`);
        }
        const userByPortfolio = new Map(
          (portfolios.data ?? []).map((row) => [row.id, row.user_id]),
        );
        for (const row of holdings.data ?? []) {
          const userId = userByPortfolio.get(row.portfolio_id);
          if (userId) affinities.push({ userId, symbol: row.symbol, kind: "owned" });
        }
      }

      return affinities;
    },
  };
}
