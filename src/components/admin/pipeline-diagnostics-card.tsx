import { Cpu } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRelativeTime } from "@/lib/utils";
import type { OrchestrationDiagnostics } from "@/features/admin/orchestration-diagnostics";

const STALE_THRESHOLD_MINUTES = 30;

function isStale(lastRunAt: string | null): boolean {
  if (!lastRunAt) return true;
  return Date.now() - new Date(lastRunAt).getTime() > STALE_THRESHOLD_MINUTES * 60_000;
}

/**
 * Internal Admin/Diagnostics V1 (Phase 15) — the one place staff can tell,
 * at a glance, whether the pg_cron-driven background pipeline is actually
 * running. `lastRunAt` older than 30 minutes (the periodic tick's own
 * cadence is far shorter than that) is flagged stale — the single most
 * useful failure mode to catch (a cron job silently stopping) with no false
 * positives from ordinary run-to-run gaps.
 */
export function PipelineDiagnosticsCard({ diagnostics }: { diagnostics: OrchestrationDiagnostics }) {
  const { lastRunAt, last24h, jobBacklog, recentFailures } = diagnostics;
  const stale = isStale(lastRunAt);

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Cpu className="text-primary size-4 shrink-0" aria-hidden="true" />
            Background pipeline
          </CardTitle>
          <Badge variant={stale ? "loss" : "profit"}>
            {lastRunAt ? (stale ? "Stale" : "Running") : "No run history"}
          </Badge>
        </div>
        <CardDescription>
          {lastRunAt
            ? `Last run completed ${formatRelativeTime(lastRunAt)}.`
            : "No orchestration run has ever completed in this environment."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Succeeded (24h)</dt>
          <dd className="text-gain text-right tabular-nums">{last24h.succeeded}</dd>
          <dt className="col-start-1 text-muted-foreground">Failed (24h)</dt>
          <dd className="text-loss text-right tabular-nums">{last24h.failed}</dd>
          <dt className="col-start-1 text-muted-foreground">Skipped (24h)</dt>
          <dd className="text-right tabular-nums">{last24h.skipped}</dd>
        </dl>
        <div className="border-border/50 flex items-center justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">Job backlog</span>
          <div className="flex items-center gap-2">
            <Badge variant="outline">{jobBacklog.pending} pending</Badge>
            <Badge variant="outline">{jobBacklog.running} running</Badge>
          </div>
        </div>
        {recentFailures.length > 0 && (
          <div className="border-border/50 flex flex-col gap-2 border-t pt-3">
            <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Recent failures
            </span>
            <ul className="flex flex-col gap-1.5">
              {recentFailures.slice(0, 5).map((failure) => (
                <li key={failure.runId} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground truncate">{failure.reasonCode}</span>
                  <span className="text-muted-foreground/70 shrink-0 tabular-nums">
                    {formatRelativeTime(failure.completedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
