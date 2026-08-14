"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn, formatRelativeTime } from "@/lib/utils";
import { resolveWhileYouWereAwayDisplayState } from "@/features/background-intelligence/presentation";
import { WhileYouWereAwayAcknowledge } from "@/components/dashboard/while-you-were-away-ack";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import {
  buildTimelineRow,
  COVERAGE_ROWS,
  COVERAGE_STATE_TEXT,
  resolveTimelineItems,
} from "@/components/dashboard/while-you-were-away-helpers";
import type {
  BackgroundIntelligenceItem,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type { DecisionEventTimelineRow } from "@/components/dashboard/today-types";

type WhileYouWereAwayProps = {
  items: BackgroundIntelligenceItem[];
  monitoringStatus: BackgroundMonitoringStatus;
  /** Radar Intelligence Presentation V2 — see `wavjor-radar.tsx`'s own doc comment; same map, same zero-fetch guarantee. */
  presentations?: Record<string, RadarIntelligencePresentation>;
  /** Dashboard Intelligence Consolidation V2 Phase 14/15/16/17 — real, compact `DecisionTransition` rows (already deduped against "Today"'s own cards by `today-composer.ts`'s `buildDecisionEventTimeline()`). Rendered first, above the existing thesis-transition timeline. */
  decisionEvents?: DecisionEventTimelineRow[];
  className?: string;
};

const SEVERITY_DOT_CLASS: Record<DecisionEventTimelineRow["severity"], string> = {
  LOW: "bg-muted-foreground/50",
  MEDIUM: "bg-muted-foreground/50",
  HIGH: "bg-gold",
  CRITICAL: "bg-loss",
};

/** Compact, timeline-density rows (Phase 17: "do not turn timeline into another massive analysis feed") — time + symbol + "From → To" only, never a duplicate of Today's full action card. */
function DecisionEventRow({ row, index }: { row: DecisionEventTimelineRow; index: number }) {
  return (
    <div
      style={{ animationDelay: `${index * 60}ms` }}
      className="animate-in fade-in slide-in-from-bottom-1 flex items-start gap-3 py-2.5 text-sm duration-300"
    >
      <span className="text-muted-foreground w-14 shrink-0 pt-0.5 text-[11px] tabular-nums">
        {formatRelativeTime(row.occurredAt)}
      </span>
      <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", SEVERITY_DOT_CLASS[row.severity])} aria-hidden="true" />
      <p className="text-foreground/90 min-w-0 flex-1">
        <span className="font-semibold">{row.symbol}</span>{" "}
        <span className="text-muted-foreground">{row.transitionLabel}</span>
        {row.priorChangeCount > 0 && (
          <span className="text-muted-foreground/60 ml-1.5 text-xs">
            (+{row.priorChangeCount} earlier change{row.priorChangeCount === 1 ? "" : "s"} today)
          </span>
        )}
      </p>
    </div>
  );
}

/** A very slow, barely-perceptible "alive" cue — reuses the exact 4s `animate-glow-pulse` keyframe every other "this is alive" indicator in the app already uses (`WavjorWatching`, `MarketShifts`), never a new animation. */
function MonitoringActiveIndicator() {
  return (
    <span className="text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium">
      <span className="relative flex size-1.5 items-center justify-center">
        <span
          className="bg-intelligence/50 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
          aria-hidden="true"
        />
        <span className="bg-intelligence relative inline-flex size-1.5 rounded-full" />
      </span>
      Monitoring active
    </span>
  );
}

/**
 * Restrained "proof of work" — supporting evidence that Wavjor actually
 * ran, never the hero (Phase 6: findings always come first). Only rendered
 * when real background history exists; `NOT_APPLICABLE` coverage rows are
 * omitted entirely rather than shown as a clutter row for something that
 * was never attempted.
 */
function MonitoringProof({ monitoringStatus }: { monitoringStatus: BackgroundMonitoringStatus }) {
  const visibleCoverageRows = COVERAGE_ROWS.filter(
    ({ key }) => monitoringStatus.coverage[key] !== "NOT_APPLICABLE",
  );

  return (
    <div className="border-border/40 flex flex-col gap-2 border-t pt-4 text-xs">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
        {monitoringStatus.lastCheckedAt && (
          <span>Last meaningful change {formatRelativeTime(monitoringStatus.lastCheckedAt)}</span>
        )}
        {monitoringStatus.monitoredAssetCount > 0 && (
          <span>
            {monitoringStatus.monitoredAssetCount} asset
            {monitoringStatus.monitoredAssetCount === 1 ? "" : "s"} monitored
          </span>
        )}
      </div>
      {visibleCoverageRows.length > 0 && (
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {visibleCoverageRows.map(({ key, label }) => (
            <span key={key} className="text-muted-foreground/80">
              {label}{" "}
              <span
                className={cn(monitoringStatus.coverage[key] === "LIMITED" && "text-foreground/70")}
              >
                {COVERAGE_STATE_TEXT[monitoringStatus.coverage[key]]}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * "While You Were Away" — server-rendered from already-computed props
 * (`getBackgroundIntelligenceAction()`, called once in `page.tsx`), never
 * its own client fetch and never a second Intelligence Engine run. Reads
 * `signal_states`/`radar_situations` history purely through the
 * `BackgroundIntelligenceItem`/`BackgroundMonitoringStatus` presentation
 * models — no raw engine rows reach this component.
 *
 * Five honest states (Trust & Activity UX) — see
 * `resolveWhileYouWereAwayDisplayState`'s doc comment; `unavailable`/
 * `never-run` are SHOWN, never hidden, and never collapsed into the same
 * generic empty state as `calm`/`calm-partial` — silently showing nothing
 * when monitoring failed or hasn't started is itself a trust gap. Findings,
 * when present, render as a vertical timeline (one real observed-time +
 * headline + why-it-matters + attention cue per row) — always come first,
 * with the monitoring-proof footer as supporting evidence underneath, never
 * the headline.
 *
 * The acknowledgement contract (`ad47ab8`/`25d2bb0`): `timelineItems`
 * (`resolveTimelineItems(items)` — currently a pure identity, see that
 * function's own doc comment) is the ONE array both rendered via `.map()`
 * below AND passed to `WhileYouWereAwayAcknowledge` — never a second,
 * independently-sliced list, never a re-fetch. The `list` state also mounts
 * `WhileYouWereAwayAcknowledge` — a tiny client-side island that fires the
 * explicit "these were actually rendered" acknowledgement once the browser
 * paints them, so this component itself can stay a Server Component (see
 * that file's own doc comment for why a server read alone must never
 * self-acknowledge). No other display state ever mounts it.
 */
export function WhileYouWereAway({
  items,
  monitoringStatus,
  presentations = {},
  decisionEvents = [],
  className,
}: WhileYouWereAwayProps) {
  const displayState = resolveWhileYouWereAwayDisplayState({
    monitoringStatus,
    itemCount: items.length,
  });
  const showMonitoringProof =
    displayState === "list" || displayState === "calm" || displayState === "calm-partial";
  const timelineItems = resolveTimelineItems(items);
  const [selected, setSelected] = useState<RadarIntelligencePresentation | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleOpenDetail(presentation: RadarIntelligencePresentation) {
    setSelected(presentation);
    setDrawerOpen(true);
  }

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
          While You Were Away
        </p>
        {showMonitoringProof && <MonitoringActiveIndicator />}
      </div>

      {decisionEvents.length > 0 && (
        <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
          {decisionEvents.map((row, index) => (
            <DecisionEventRow key={row.id} row={row} index={index} />
          ))}
        </div>
      )}

      {displayState === "unavailable" && (
        <p className="text-foreground/80 text-sm">
          Wavjor couldn&apos;t complete its latest monitoring cycle. It will keep trying
          automatically — check back shortly.
        </p>
      )}

      {displayState === "starting" && (
        <p className="text-foreground/80 text-sm">
          Wavjor is starting to monitor your portfolio and watchlist. Check back soon for updates.
        </p>
      )}

      {displayState === "calm" && (
        <p className="text-foreground/80 text-sm">
          No important changes were detected from the available data. Wavjor is still monitoring
          your portfolio and watchlist.
        </p>
      )}

      {displayState === "calm-partial" && (
        <div className="flex flex-col gap-1.5">
          <p className="text-foreground/80 text-sm">
            No important changes were detected from the available data. Wavjor is still monitoring
            your portfolio and watchlist.
          </p>
          <p className="text-muted-foreground/80 text-xs">
            {COVERAGE_ROWS.filter(({ key }) => monitoringStatus.coverage[key] === "LIMITED")
              .map(({ label }) => `${label} coverage is currently limited.`)
              .join(" ")}
          </p>
        </div>
      )}

      {displayState === "list" && (
        <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
          <WhileYouWereAwayAcknowledge items={timelineItems} />
          {timelineItems.map((item, index) => {
            const row = buildTimelineRow(item);
            const dotClass = row.emphasis === "strong" ? "bg-loss" : "bg-muted-foreground/50";
            return (
              <div
                key={row.id}
                style={{ animationDelay: `${index * 70}ms` }}
                className="animate-in fade-in slide-in-from-bottom-1 grid grid-cols-[52px_1fr] items-start gap-4 py-4 duration-300"
              >
                <div className="flex flex-col items-start gap-2 pt-0.5">
                  <span className="text-muted-foreground text-[11px] tabular-nums">{row.time}</span>
                  <span
                    className={cn("size-1.5 shrink-0 rounded-full", dotClass)}
                    aria-hidden="true"
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1.5">
                  <div className="flex max-w-lg flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span
                      className={cn(
                        "text-sm",
                        row.emphasis === "strong"
                          ? "text-foreground font-semibold"
                          : "text-foreground/85 font-medium",
                      )}
                    >
                      {row.headline}
                    </span>
                    <Badge variant={row.badgeVariant} className="shrink-0">
                      {row.attentionLabel}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground max-w-lg text-sm leading-relaxed">
                    {row.whyItMatters}
                  </p>
                  {row.thesisTransitionLabel && (
                    <p className="text-intelligence/90 text-xs font-medium">
                      {row.thesisTransitionLabel}
                    </p>
                  )}
                  {presentations[row.id]?.humanAction && (
                    <p className={cn("text-sm font-semibold", HUMAN_ACTION_TONE_TEXT_CLASS[presentations[row.id]!.humanAction!.tone])}>
                      {presentations[row.id]!.humanAction!.label}
                    </p>
                  )}
                  <p className="text-muted-foreground/70 text-xs">
                    {row.noveltyLabel} · {row.confidenceLabel}
                  </p>
                  {row.trustCaveat && (
                    <p className="text-muted-foreground/70 text-xs italic">{row.trustCaveat}</p>
                  )}
                  {(() => {
                    const presentation = presentations[row.id];
                    if (presentation) {
                      return (
                        <button
                          type="button"
                          onClick={() => handleOpenDetail(presentation)}
                          className="text-intelligence group mt-1 inline-flex items-center gap-1.5 text-sm font-semibold"
                        >
                          Why Wavjor thinks this
                          <ArrowRight
                            className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                            aria-hidden="true"
                          />
                        </button>
                      );
                    }
                    if (!row.href) return null;
                    return (
                      <Link
                        href={row.href}
                        className="text-intelligence group mt-1 inline-flex items-center gap-1.5 text-sm font-semibold"
                      >
                        View details
                        <ArrowRight
                          className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </Link>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showMonitoringProof && <MonitoringProof monitoringStatus={monitoringStatus} />}

      <RadarIntelligenceDrawer
        presentation={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </section>
  );
}
