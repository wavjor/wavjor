"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import type { DashboardToday, DashboardTodayItem } from "@/components/dashboard/today-types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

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

/** Locale-aware equivalent of `human-action-engine/presentation.ts`'s `buildConfidenceDisplay` — same exact logic, rendered from the raw `confidenceBand` enum via `t()` instead of a pre-baked English string. Kept local to this component rather than changing the shared helper's signature, since that helper has other non-Dashboard callers not audited in this pass. */
function useConfidenceText(item: DashboardTodayItem): string {
  const t = useTranslations("dashboard");
  const tBand = useTranslations("confidenceBand");
  if (item.confidencePercent <= 0) {
    return item.isCriticalOverride ? t("criticalOverride") : t("confidenceUnavailable");
  }
  return t("confidenceWithPercent", { label: tBand(item.confidenceBand), percent: item.confidencePercent });
}

function TodayCardBody({ item }: { item: DashboardTodayItem }) {
  const t = useTranslations("dashboard");
  const tAction = useTranslations("humanAction");
  const tBasis = useTranslations("decisionBasis");
  const confidenceText = useConfidenceText(item);
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-muted-foreground text-xs font-semibold tracking-[0.12em] uppercase">
          {item.symbol}
        </span>
        {item.changedFrom && (
          <span className="text-muted-foreground/70 shrink-0 text-[11px] font-medium">
            {t("changedFrom", { label: tAction(item.changedFrom) })}
          </span>
        )}
      </div>
      <p className={cn("font-heading text-lg leading-tight font-bold", HUMAN_ACTION_TONE_TEXT_CLASS[item.tone])}>
        {tAction(item.action)}
      </p>
      <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
        {t("basedOn", { basis: tBasis(item.decisionBasis) })}
      </span>
      <p className="text-foreground/85 text-sm leading-relaxed">{item.reason}</p>
      {item.watchNext.length > 0 && (
        <p className="text-muted-foreground/70 text-xs">{t("watching", { items: item.watchNext.join(" · ") })}</p>
      )}
      <p className="text-muted-foreground mt-auto text-xs">{confidenceText}</p>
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
  const t = useTranslations("dashboard");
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
      <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">{t("todayLabel")}</p>

      {today.displayState === "calm" ? (
        <div className="border-border/40 flex flex-col gap-1.5 border-t pt-5">
          <p className="text-foreground text-base font-semibold">{t("noActionNeededTitle")}</p>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t("noActionNeededDescription")}
          </p>
          {monitoredCount > 0 && (
            <p className="text-muted-foreground/70 text-xs">
              {t("stillMonitoring", { count: monitoredCount })}
            </p>
          )}
        </div>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            {t("thingsNeedAttention", { count: today.items.length })}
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
                {t("moreInOpportunities", { count: today.moreCount })}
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
