import { Radar } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatRelativeTime } from "@/lib/utils";
import type { RadarCoverageDiagnostics } from "@/features/admin/radar-diagnostics";

/**
 * Wavjor Radar Expansion (sections 25/26) — staff-only coverage view,
 * matching `PipelineDiagnosticsCard`'s existing conventions exactly (same
 * `Card`/`Badge`/`dl` shapes, no new styling). Every stat is a REAL
 * aggregate from `getRadarCoverageDiagnostics()`; a `null` field renders as
 * "Not available" rather than a fabricated zero or dash implying data
 * exists when it doesn't.
 */
export function RadarDiagnosticsCard({ diagnostics }: { diagnostics: RadarCoverageDiagnostics }) {
  const {
    assetsMonitored,
    assetClassBreakdown,
    situationsFused,
    staleSituations,
    ownedVsNonOwned,
    marketWideCount,
    newsEventCoverage,
    regimeHealthy,
    lastRunByJobType,
    candidateMateriality,
    cryptoTier2Coverage,
  } = diagnostics;

  const jobTypeEntries = Object.entries(lastRunByJobType).sort(([a], [b]) => a.localeCompare(b));

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <Radar className="text-primary size-4 shrink-0" aria-hidden="true" />
            Wavjor Radar coverage
          </CardTitle>
          <Badge variant={regimeHealthy ? "profit" : "outline"}>
            {regimeHealthy ? "Regime live" : "Regime unavailable"}
          </Badge>
        </div>
        <CardDescription>
          Bounded sample of active situations across every user — real aggregate coverage, never a fabricated figure.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-3 gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Assets monitored</dt>
          <dd className="col-span-2 text-right tabular-nums">{assetsMonitored}</dd>
          <dt className="text-muted-foreground">Crypto / Equity / Other</dt>
          <dd className="col-span-2 text-right tabular-nums">
            {assetClassBreakdown.crypto} / {assetClassBreakdown.equity} / {assetClassBreakdown.other}
          </dd>
          <dt className="text-muted-foreground">Owned / Not owned / Unclassified</dt>
          <dd className="col-span-2 text-right tabular-nums">
            {ownedVsNonOwned.owned} / {ownedVsNonOwned.notOwned} / {ownedVsNonOwned.unclassified}
          </dd>
          <dt className="text-muted-foreground">Market Wide (live, evidentiary)</dt>
          <dd className="col-span-2 text-right tabular-nums">{marketWideCount}</dd>
          <dt className="text-muted-foreground">Stale situations (&gt;72h)</dt>
          <dd className="col-span-2 text-right tabular-nums">{staleSituations}</dd>
          <dt className="text-muted-foreground">News/event coverage (live / other)</dt>
          <dd className="col-span-2 text-right tabular-nums">
            {newsEventCoverage.live} / {newsEventCoverage.mockOrUnavailable}
          </dd>
        </dl>

        <div className="border-border/50 flex items-center justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">Radar Fusion</span>
          <span className="tabular-nums">
            {situationsFused.symbolGroupsFusable} symbol{situationsFused.symbolGroupsFusable === 1 ? "" : "s"} ·{" "}
            {situationsFused.situationsAbsorbable} signal{situationsFused.situationsAbsorbable === 1 ? "" : "s"} folded
          </span>
        </div>

        <div className="border-border/50 flex flex-col gap-2 border-t pt-3">
          <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Crypto rotation coverage
          </span>
          {cryptoTier2Coverage ? (
            <dl className="grid grid-cols-3 gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Always-on (Tier 1)</dt>
              <dd className="col-span-2 text-right tabular-nums">{cryptoTier2Coverage.alwaysOnCount}</dd>
              <dt className="text-muted-foreground">Scanned this cycle</dt>
              <dd className="col-span-2 text-right tabular-nums">
                {cryptoTier2Coverage.rotatingScannedThisCycle} / {cryptoTier2Coverage.rotatingWindowSize} window
              </dd>
              <dt className="text-muted-foreground">Rotating pool ever scanned</dt>
              <dd className="col-span-2 text-right tabular-nums">
                {cryptoTier2Coverage.rotatingEverScanned} / {cryptoTier2Coverage.rotatingPoolSize}
              </dd>
              <dt className="text-muted-foreground">Never scanned</dt>
              <dd className="col-span-2 text-right tabular-nums">{cryptoTier2Coverage.neverScanned}</dd>
              <dt className="text-muted-foreground">Last scan</dt>
              <dd className="col-span-2 text-right tabular-nums">
                {cryptoTier2Coverage.lastScanAt ? formatRelativeTime(cryptoTier2Coverage.lastScanAt) : "Never"}
              </dd>
              <dt className="text-muted-foreground">Tier 2 attempted (last cycle)</dt>
              <dd className="col-span-2 text-right tabular-nums">
                {cryptoTier2Coverage.attemptedLastCycle ?? "Not available"}
              </dd>
              <dt className="text-muted-foreground">First-pass success / Retry-recovered</dt>
              <dd className="col-span-2 text-right tabular-nums">
                {cryptoTier2Coverage.firstPassSuccessLastCycle ?? "—"} /{" "}
                {cryptoTier2Coverage.retryRecoveredLastCycle ?? "—"}
              </dd>
              <dt className="text-muted-foreground">Final failures (last cycle)</dt>
              <dd className="col-span-2 text-right tabular-nums">
                {cryptoTier2Coverage.finalFailureLastCycle ?? "Not available"}
              </dd>
              {cryptoTier2Coverage.failuresByCategoryLastCycle && (
                <>
                  <dt className="text-muted-foreground">Failure reasons</dt>
                  <dd className="col-span-2 text-right text-xs">
                    {Object.entries(cryptoTier2Coverage.failuresByCategoryLastCycle)
                      .map(([category, count]) => `${category}:${count}`)
                      .join(", ")}
                  </dd>
                </>
              )}
            </dl>
          ) : (
            <span className="text-muted-foreground/70 text-sm">Not available</span>
          )}
        </div>

        <div className="border-border/50 flex items-center justify-between border-t pt-3 text-sm">
          <span className="text-muted-foreground">Candidate materiality</span>
          {candidateMateriality ? (
            <span className="tabular-nums">
              {candidateMateriality.qualifying} qualifying / {candidateMateriality.droppedByMateriality} dropped
            </span>
          ) : (
            <span className="text-muted-foreground/70">Not available</span>
          )}
        </div>

        {jobTypeEntries.length > 0 && (
          <div className="border-border/50 flex flex-col gap-2 border-t pt-3">
            <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Last run by job type
            </span>
            <ul className="flex flex-col gap-1.5">
              {jobTypeEntries.map(([jobType, lastRunAt]) => (
                <li key={jobType} className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground truncate">{jobType}</span>
                  <span className="text-muted-foreground/70 shrink-0 tabular-nums">
                    {lastRunAt ? formatRelativeTime(lastRunAt) : "Never"}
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
