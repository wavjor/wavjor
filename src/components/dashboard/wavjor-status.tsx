import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { WavjorActivityStatus } from "@/features/always-on-status/types";
import type { DashboardWatchSummary } from "@/components/dashboard/today-types";

/**
 * Dashboard Intelligence Consolidation V2 Phase 19/20/40 — the Dashboard's
 * final, lightest-weight section: replaces the full "Wavjor Radar" card
 * grid and "Wavjor Is Watching" row list on the main Dashboard with one
 * truthful, human-summarized line. Radar/Watching's own routes/components/
 * data are untouched (Phase 19: "Do not delete Radar route/functionality")
 * — this only changes what the DASHBOARD renders, never removes the
 * underlying feature.
 *
 * `activityStatus` is the SAME value `DashboardHeader`'s
 * `WavjorActivityIndicator` already renders — reused verbatim here, never a
 * second freshness computation (Phase 4). `watchSummary` comes from
 * `buildWatchSummary()` (`today-composer.ts`), itself derived from data
 * every other Dashboard section already fetched.
 */
export async function WavjorStatus({
  activityStatus,
  watchSummary,
  className,
}: {
  activityStatus: WavjorActivityStatus;
  watchSummary: DashboardWatchSummary;
  className?: string;
}) {
  const t = await getTranslations("dashboard");
  const checkedText = activityStatus.lastCheckedAt
    ? t("checkedAt", { time: formatRelativeTime(activityStatus.lastCheckedAt) })
    : activityStatus.label;

  return (
    <section
      className={cn(
        "border-border/40 flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-sm",
        className,
      )}
    >
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-xs font-semibold tracking-[0.12em] uppercase">{t("wavjorStatusLabel")}</span>
        <span>{checkedText}</span>
        {watchSummary.monitoredCount > 0 && (
          <span>
            {t("monitoringSituations", { count: watchSummary.monitoredCount })}
          </span>
        )}
        {watchSummary.needsAttentionCount > 0 && (
          <span className="text-foreground/80">
            {t("needsAttentionCount", { count: watchSummary.needsAttentionCount })}
          </span>
        )}
      </div>
      <Link href="/opportunities" className="text-intelligence text-xs font-semibold">
        {t("openOpportunities")}
      </Link>
    </section>
  );
}
