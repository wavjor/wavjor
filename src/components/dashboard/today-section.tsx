"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import type { DashboardToday, DashboardTodayItem } from "@/components/dashboard/today-types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { buildConfidenceDisplay } from "@/features/human-action-engine/presentation";

/**
 * Dashboard Intelligence Consolidation V2 — "Today," the ONE primary
 * decision surface replacing "Today's Brief" + "What Matters to You Today."
 * Purely presentational: `today` arrives already fully composed by
 * `composeDashboardToday()` (`today-composer.ts`) — this component never
 * ranks, filters, or recomputes anything, and never fetches. A card with a
 * real Radar presentation opens the shared `RadarIntelligenceDrawer`; one
 * without falls back to a plain Asset Detail link — same "drawer first,
 * Asset Detail secondary" navigation contract every other Action-First
 * surface (`wavjor-radar.tsx`, `opportunity-card.tsx`) already follows.
 */

const CARD_CLASS =
  "group border-border/50 bg-white/[0.02] hover:border-intelligence/30 hover:shadow-edge-intelligence flex h-full flex-col gap-2.5 rounded-2xl border p-5 text-left transition-colors duration-200 hover:-translate-y-0.5 hover:bg-white/[0.035] focus-visible:ring-ring/50 focus-visible:ring-2 focus-visible:outline-none";

function TodayCardBody({ item }: { item: DashboardTodayItem }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-muted-foreground text-xs font-semibold tracking-[0.12em] uppercase">
          {item.symbol}
        </span>
        {item.changedFromLabel && (
          <span className="text-muted-foreground/70 shrink-0 text-[11px] font-medium">
            {item.changedFromLabel}
          </span>
        )}
      </div>
      <p className={cn("font-heading text-lg leading-tight font-bold", HUMAN_ACTION_TONE_TEXT_CLASS[item.tone])}>
        {item.actionLabel}
      </p>
      <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
        Based on: {item.decisionBasisLabel}
      </span>
      <p className="text-foreground/85 text-sm leading-relaxed">{item.reason}</p>
      {item.watchNext.length > 0 && (
        <p className="text-muted-foreground/70 text-xs">Watching: {item.watchNext.join(" · ")}</p>
      )}
      <p className="text-muted-foreground mt-auto text-xs">
        {buildConfidenceDisplay({
          confidenceLabel: item.confidenceLabel,
          confidencePercent: item.confidencePercent,
          isCriticalOverride: item.isCriticalOverride,
        }).text}
      </p>
    </>
  );
}

function TodayCard({
  item,
  onOpenDrawer,
}: {
  item: DashboardTodayItem;
  onOpenDrawer: (presentationId: string) => void;
}) {
  if (item.presentationId) {
    return (
      <button type="button" onClick={() => onOpenDrawer(item.presentationId as string)} className={CARD_CLASS}>
        <TodayCardBody item={item} />
      </button>
    );
  }
  return (
    <Link href={item.href} className={CARD_CLASS}>
      <TodayCardBody item={item} />
    </Link>
  );
}

export function TodaySection({
  today,
  presentations = {},
  monitoredCount = 0,
  moreHref = "/opportunities",
  className,
}: {
  today: DashboardToday;
  presentations?: Record<string, RadarIntelligencePresentation>;
  monitoredCount?: number;
  moreHref?: string;
  className?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleOpenDrawer(presentationId: string) {
    if (!presentations[presentationId]) return;
    setSelectedId(presentationId);
    setDrawerOpen(true);
  }

  const selected = selectedId ? (presentations[selectedId] ?? null) : null;
  const gridClass =
    today.items.length === 1 ? "max-w-2xl" : "grid grid-cols-1 gap-4 sm:grid-cols-2";

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">Today</p>

      {today.displayState === "calm" ? (
        <div className="border-border/40 flex flex-col gap-1.5 border-t pt-5">
          <p className="text-foreground text-base font-semibold">No action needed today</p>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Wavjor checked your portfolio and watchlist recently and found no material decision changes.
          </p>
          {monitoredCount > 0 && (
            <p className="text-muted-foreground/70 text-xs">
              Wavjor is still monitoring {monitoredCount} situation{monitoredCount === 1 ? "" : "s"} in the
              background.
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            {today.items.length} thing{today.items.length === 1 ? "" : "s"} need
            {today.items.length === 1 ? "s" : ""} your attention.
          </p>
          <div className={gridClass}>
            {today.items.map((item) => (
              <TodayCard key={item.id} item={item} onOpenDrawer={handleOpenDrawer} />
            ))}
          </div>
          {today.moreCount > 0 && (
            <div className="flex justify-end text-xs">
              <Link
                href={moreHref}
                className="text-intelligence inline-flex shrink-0 items-center gap-1 font-semibold"
              >
                {today.moreCount} more item{today.moreCount === 1 ? "" : "s"} in Opportunities / Radar
                <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          )}
        </>
      )}

      <RadarIntelligenceDrawer presentation={selected} open={drawerOpen} onOpenChange={setDrawerOpen} />
    </section>
  );
}
