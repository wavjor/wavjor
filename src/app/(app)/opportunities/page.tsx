import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { OpportunityScopeTabs } from "@/components/opportunities/opportunity-scope-tabs";
import { OpportunitiesFeed } from "@/components/opportunities/opportunities-feed";
import { getOpportunitiesFeedAction } from "@/features/opportunities/actions";
import {
  buildOpportunitiesUrl,
  parseOpportunitiesUrlState,
  type OpportunitiesSearchParams,
} from "@/features/opportunities/url-params";
import {
  resolveOpportunitiesStatusBanner,
  type OpportunitiesStatusBanner,
} from "@/features/opportunities/status-presentation";
import {
  getServerMarketStatusForUser,
  getServerWavjorActivityStatus,
} from "@/features/always-on-status/service";
import { formatRelativeTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Opportunities" };

/**
 * `/opportunities` — Opportunities Page V1. The full-browsing counterpart
 * to Dashboard Radar's "top few" summary; see `features/opportunities/
 * service.ts`'s own doc comment for the complete zero-new-cost query chain.
 * Rollout-gated: `getOpportunitiesFeedAction()` resolves the
 * `market_intelligence_v2_discovery` flag server-side before this page ever
 * renders real data, so an ineligible user gets the honest
 * "not available yet" state below — never a partially-redacted feed.
 */
export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<OpportunitiesSearchParams>;
}) {
  const params = await searchParams;
  const state = parseOpportunitiesUrlState(params);
  const hasNonScopeFilter =
    state.thesis !== null || state.action !== null || state.risk !== null || state.quality !== null;
  const hasActiveFilters = state.scope !== "ALL" || hasNonScopeFilter;
  const isScopeOnlyFilter = state.scope !== "ALL" && !hasNonScopeFilter;

  const result = await getOpportunitiesFeedAction({
    scope: state.scope,
    sort: state.sort,
    filter: {
      thesisState: state.thesis ?? undefined,
      action: state.action ?? undefined,
      riskAlignment: state.risk ?? undefined,
      setupQualityBand: state.quality ?? undefined,
    },
    cursor: state.cursor,
  });

  // Weekend / Market-Closed Opportunities Audit — a genuine, session-aware
  // status line reusing the SAME already-built primitives the Dashboard's
  // own Always-On indicator reads (no new provider/scanner call, no second
  // parallel session model). Only resolved when there's a real feed to
  // attach a status line to.
  let statusBanner: OpportunitiesStatusBanner | null = null;
  // Ultimate Pass Part 4 §4 — RADAR_LAST_CHECKED, a REAL and DIFFERENT
  // signal from `result.scanStatus.lastScannedAt` ("last time evidence
  // actually changed"): this is the heartbeat, `getServerWavjorActivityStatus()`'s
  // `lastCheckedAt`, which advances every ~10-20min cycle regardless of
  // whether anything material happened. Both were already computed on this
  // page (`activityStatus` was fetched only to feed `resolveOpportunitiesStatusBanner`
  // and then discarded) — this just also renders the raw timestamp instead
  // of collapsing it into the SYSTEM_DELAYED/STALE/MARKET_CLOSED banner
  // alone, so a healthy-but-quiet state reads as "Radar checked 8m ago ·
  // Last new opportunity 2d ago" rather than one ambiguous line.
  let radarLastCheckedAt: string | null = null;
  if (result.status === "OK") {
    const [activityStatus, marketStatus] = await Promise.all([
      getServerWavjorActivityStatus(),
      getServerMarketStatusForUser(),
    ]);
    radarLastCheckedAt = activityStatus.lastCheckedAt;
    statusBanner = resolveOpportunitiesStatusBanner({
      isStale: result.scanStatus.isStale,
      activityState: activityStatus.state,
      sessions: marketStatus.sessions,
      marketStatusCopy: marketStatus.copy,
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Opportunities"
        description="Wavjor is continuously scanning the market for setups worth your attention."
      />

      {result.status === "OK" && (
        <div className="-mt-2 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-muted-foreground text-xs">
              {result.scanStatus.scannedCount} scanned · {result.totalMatching} opportunit
              {result.totalMatching === 1 ? "y" : "ies"} available
              {radarLastCheckedAt && <> · Radar checked {formatRelativeTime(radarLastCheckedAt)}</>}
              {result.scanStatus.lastScannedAt && (
                <>
                  {" "}
                  · Last new opportunity {formatRelativeTime(result.scanStatus.lastScannedAt)}
                </>
              )}
            </p>
            {statusBanner && statusBanner.kind !== "MARKET_CLOSED" && (
              <Badge
                variant="loss"
                className="text-[10px]"
                data-testid="opportunities-status-banner"
                data-banner-kind={statusBanner.kind}
              >
                {statusBanner.label}
              </Badge>
            )}
            {statusBanner?.kind === "MARKET_CLOSED" && (
              <Badge
                variant="outline"
                className="text-[10px]"
                data-testid="opportunities-status-banner"
                data-banner-kind={statusBanner.kind}
              >
                {statusBanner.label}
              </Badge>
            )}
          </div>
          {statusBanner?.kind === "MARKET_CLOSED" && (
            <p className="text-muted-foreground max-w-2xl text-xs leading-relaxed">
              {statusBanner.note}
            </p>
          )}
        </div>
      )}

      {result.status === "NOT_ELIGIBLE" && (
        <div className="border-border/40 flex flex-col items-center gap-2 rounded-2xl border border-dashed py-16 text-center">
          <p className="text-foreground/80 text-sm">Opportunities is not available yet.</p>
          <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
            This experience is rolling out gradually. Wavjor will let you know when it&apos;s ready
            for your account.
          </p>
        </div>
      )}

      {result.status === "UNAVAILABLE" && (
        <div className="border-border/40 flex flex-col items-center gap-2 rounded-2xl border border-dashed py-16 text-center">
          <p className="text-foreground/80 text-sm">
            Wavjor couldn&apos;t load Opportunities right now.
          </p>
          <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
            It will keep trying automatically — check back shortly.
          </p>
        </div>
      )}

      {result.status === "OK" && (
        <>
          <OpportunityScopeTabs state={state} />

          <OpportunitiesFeed
            items={result.items}
            featured={result.featured}
            hasMore={result.nextCursor !== null}
            nextPageUrl={buildOpportunitiesUrl(state, { cursor: result.nextCursor })}
            totalMatching={result.totalMatching}
            hasActiveFilters={hasActiveFilters}
            isFiltered={hasActiveFilters}
            clearFiltersUrl="/opportunities"
            scope={state.scope}
            isScopeOnlyFilter={isScopeOnlyFilter}
          />
        </>
      )}
    </div>
  );
}
