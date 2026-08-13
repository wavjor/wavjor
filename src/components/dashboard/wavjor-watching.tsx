"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn, formatRelativeTime } from "@/lib/utils";
import { useAlertsStore } from "@/stores/alerts-store";
import {
  buildMonitoringRows,
  MAX_DISPLAYED_MONITORING_ROWS,
  type MonitoringRow,
} from "@/components/dashboard/wavjor-watching-helpers";
import type {
  BackgroundIntelligenceItem,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

function MonitoringRowView({ row, index }: { row: MonitoringRow; index: number }) {
  const isTriggered = row.statusLabel === "Triggered today";

  const content = (
    <>
      <span className="relative mt-1 flex size-2 shrink-0 items-center justify-center">
        <span
          className={cn(
            "absolute inset-0 rounded-full blur-[2px]",
            isTriggered ? "bg-intelligence/60 animate-glow-pulse" : "bg-intelligence/30",
          )}
          aria-hidden="true"
        />
        <span className="bg-intelligence relative size-1.5 rounded-full" />
      </span>
      {/* `entity` truncates (a short identifier — ticker/label, single line by
          design); `label` (the real threshold/metric text) never does — it
          wraps instead, so a genuinely long condition (e.g. a long
          `metricLabel`) is always fully readable, never silently cut. */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{row.entity}</p>
        <p className="text-muted-foreground text-xs leading-relaxed">{row.label}</p>
      </div>
      <span
        className={cn(
          "shrink-0 pt-0.5 text-xs font-medium",
          isTriggered ? "text-intelligence" : "text-muted-foreground",
        )}
      >
        {row.statusLabel}
      </span>
    </>
  );

  const rowClassName =
    "animate-in fade-in slide-in-from-bottom-1 flex items-start gap-3 py-3 duration-300";

  return row.href ? (
    <Link
      href={row.href}
      style={{ animationDelay: `${index * 60}ms` }}
      className={cn(rowClassName, "-mx-2 rounded-lg px-2 transition-colors hover:bg-white/[0.03]")}
    >
      {content}
    </Link>
  ) : (
    <div style={{ animationDelay: `${index * 60}ms` }} className={rowClassName}>
      {content}
    </div>
  );
}

/**
 * "Wavjor Is Watching" — the calmest main Dashboard section: a compact,
 * persistent monitoring summary, not a second findings feed. Real, enabled
 * `alert_rules` (via `useAlertsStore`, hydrated from Supabase, same store
 * every other alert-aware surface reads) merged with real WATCHING-tier
 * `BackgroundIntelligenceItem`s (already fail-closed/capped by
 * `background-intelligence/service.ts`, passed down as a prop — this
 * component never fetches them itself). All selection/dedup/merge logic
 * lives in `wavjor-watching-helpers.ts`'s `buildMonitoringRows()`:
 * semantic duplicates (same alertName, or the exact same symbol/type/
 * threshold) collapse to one row; a background row sharing an already-
 * shown alert row's entity is dropped rather than repeated. Status
 * language stays to "Active"/"Watching"/"Triggered today" — this section
 * communicates that Wavjor is monitoring, never that something is
 * currently wrong, regardless of how many rules exist.
 *
 * `monitoringStatus` is the same object `page.tsx` already fetched once
 * for `PortfolioCommand`/`WhileYouWereAway` — reused here only for "last
 * background check," never the full coverage panel (that detail belongs to
 * While You Were Away alone).
 */
export function WavjorWatching({
  className,
  backgroundItems = [],
  monitoringStatus,
  presentations = {},
}: {
  className?: string;
  backgroundItems?: BackgroundIntelligenceItem[];
  monitoringStatus: BackgroundMonitoringStatus;
  presentations?: Record<string, RadarIntelligencePresentation>;
}) {
  const rules = useAlertsStore((state) => state.rules);
  const { rows, totalMonitoredCount } = buildMonitoringRows({
    alertRules: rules,
    backgroundWatchingItems: backgroundItems,
    presentations,
  });
  const hasMore = totalMonitoredCount > MAX_DISPLAYED_MONITORING_ROWS;

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
          Wavjor Is Watching
        </p>
        {totalMonitoredCount > 0 && (
          <span className="text-muted-foreground shrink-0 text-xs font-medium">
            {totalMonitoredCount} monitored
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="border-border/40 flex flex-col items-start gap-3 border-t pt-5">
          <p className="text-foreground/80 text-sm">No active monitoring items yet.</p>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Create a price or portfolio alert so Wavjor can start watching for you.
          </p>
          <Link href="/alerts" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Create alert
          </Link>
        </div>
      ) : (
        <>
          <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
            {rows.map((row, index) => (
              <MonitoringRowView key={row.id} row={row} index={index} />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            {monitoringStatus.lastCheckedAt ? (
              <span className="text-muted-foreground">
                Last background check {formatRelativeTime(monitoringStatus.lastCheckedAt)}
              </span>
            ) : (
              <span />
            )}
            {hasMore && (
              <Link
                href="/alerts"
                className="text-intelligence inline-flex shrink-0 items-center gap-1 font-semibold"
              >
                View all monitoring
                <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
              </Link>
            )}
          </div>
        </>
      )}
    </section>
  );
}
