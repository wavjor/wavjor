import { Fragment } from "react";
import { History } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRelativeTime } from "@/lib/utils";
import type { AssetClassLastSuccess, RecentScanCycle } from "@/features/admin/radar-diagnostics";

/**
 * Ultimate Pass Part 4 §3 — "an operator can answer WHY Radar is not
 * producing useful output" for `GLOBAL_MARKET_SCAN` specifically (the
 * per-user Radar-situation side is `RadarDiagnosticsCard`'s job). Every row
 * is a REAL `orchestration_runs` record; an empty list renders its own
 * honest empty state rather than a fabricated placeholder.
 */
export function RadarScanCyclesCard({
  cycles,
  lastSuccessByAssetClass,
}: {
  cycles: RecentScanCycle[];
  lastSuccessByAssetClass: AssetClassLastSuccess[];
}) {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="text-primary size-4 shrink-0" aria-hidden="true" />
          Recent scan cycles
        </CardTitle>
        <CardDescription>
          Last {cycles.length || 0} real GLOBAL_MARKET_SCAN runs, each cycle&apos;s own recorded counts.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {cycles.length === 0 ? (
          <span className="text-muted-foreground/70 text-sm">No scan cycles recorded yet.</span>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="text-muted-foreground border-border/50 border-b text-left">
                  <th className="py-1.5 pr-2 font-medium">Started</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Universe</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Enriched</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Filtered</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Persisted</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Crypto T2 attempt</th>
                  <th className="py-1.5 text-right font-medium">Crypto T2 fail</th>
                </tr>
              </thead>
              <tbody>
                {cycles.map((cycle) => (
                  <tr key={cycle.startedAt} className="border-border/30 border-b last:border-0">
                    <td className="py-1.5 pr-2 tabular-nums">{formatRelativeTime(cycle.startedAt)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{cycle.universeSize}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{cycle.enrichedCount}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{cycle.filteredCount}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{cycle.candidatesPersisted}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">
                      {cycle.cryptoTier2Attempted ?? "—"}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{cycle.cryptoTier2FinalFailure ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="border-border/50 flex flex-col gap-2 border-t pt-3">
          <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Last qualifying candidate by asset class
          </span>
          {lastSuccessByAssetClass.length === 0 ? (
            <span className="text-muted-foreground/70 text-sm">Not available</span>
          ) : (
            <dl className="grid grid-cols-3 gap-x-4 gap-y-1.5 text-sm">
              {lastSuccessByAssetClass.map((entry) => (
                <Fragment key={entry.assetClass}>
                  <dt className="text-muted-foreground capitalize">{entry.assetClass}</dt>
                  <dd className="col-span-2 text-right tabular-nums">
                    {entry.lastQualifyingAt ? formatRelativeTime(entry.lastQualifyingAt) : "Never qualified"}
                    {entry.lastSeenAt && (
                      <span className="text-muted-foreground/70 ml-2 text-xs">
                        (scanned {formatRelativeTime(entry.lastSeenAt)})
                      </span>
                    )}
                  </dd>
                </Fragment>
              ))}
            </dl>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
