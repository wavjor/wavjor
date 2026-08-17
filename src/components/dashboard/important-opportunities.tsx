"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import type { DashboardTodayItem } from "@/components/dashboard/today-types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Dashboard Intelligence Consolidation V2 Phase 21/22/23 — a small,
 * secondary teaser for the strongest UNOWNED buy candidates
 * (`selectImportantOpportunities()`, `today-composer.ts`), deliberately kept
 * separate from "Today" (which prioritizes owned-position decisions).
 * Empty is a legitimate, honestly-rendered state — never hidden entirely
 * (Phase 25's calm-day example still shows this section, saying so
 * plainly), and never padded with an Early Signal / WAIT-tier candidate.
 */
export function ImportantOpportunities({
  opportunities,
  presentations = {},
  className,
}: {
  opportunities: DashboardTodayItem[];
  presentations?: Record<string, RadarIntelligencePresentation>;
  className?: string;
}) {
  const t = useTranslations("dashboard");
  const tAction = useTranslations("humanAction");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleOpen(item: DashboardTodayItem) {
    if (!item.presentationId || !presentations[item.presentationId]) return;
    setSelectedId(item.presentationId);
    setDrawerOpen(true);
  }

  const selected = selectedId ? (presentations[selectedId] ?? null) : null;

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
        {t("importantOpportunitiesTitle")}
      </p>

      {opportunities.length === 0 ? (
        <p className="text-muted-foreground border-border/40 border-t pt-4 text-sm">
          {t("noStrongOpportunities")}
        </p>
      ) : (
        <div className="border-border/40 flex flex-col divide-y divide-[var(--border)]/40 border-t">
          {opportunities.map((item) => {
            const openable = Boolean(item.presentationId && presentations[item.presentationId]);
            const rowContent = (
              <>
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-2">
                    <span className="text-foreground text-sm font-semibold">{item.symbol}</span>
                    <span className={cn("text-sm font-semibold", HUMAN_ACTION_TONE_TEXT_CLASS[item.tone])}>
                      {tAction(item.action)}
                    </span>
                  </p>
                  <p className="text-muted-foreground truncate text-xs leading-relaxed">{item.reason}</p>
                </div>
                <span className="text-muted-foreground shrink-0 text-xs">{item.confidencePercent}%</span>
              </>
            );
            const rowClass = "flex items-center gap-3 py-3 text-left";
            return openable ? (
              <button key={item.id} type="button" onClick={() => handleOpen(item)} className={rowClass}>
                {rowContent}
              </button>
            ) : (
              <Link key={item.id} href={item.href} className={rowClass}>
                {rowContent}
              </Link>
            );
          })}
        </div>
      )}

      <div className="flex justify-end text-xs">
        <Link href="/opportunities" className="text-intelligence inline-flex shrink-0 items-center gap-1 font-semibold">
          {t("seeAllOpportunities")}
          <ArrowRight className="size-3 shrink-0" aria-hidden="true" />
        </Link>
      </div>

      <RadarIntelligenceDrawer presentation={selected} open={drawerOpen} onOpenChange={setDrawerOpen} />
    </section>
  );
}
