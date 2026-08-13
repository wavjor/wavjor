"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn, formatRelativeTime } from "@/lib/utils";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import type { DailyBrief as DailyBriefData } from "@/components/dashboard/daily-brief-types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

type DailyBriefProps = {
  brief: DailyBriefData;
  /** Radar Intelligence Presentation V2 — same zero-fetch map every other section already has; only highlights with a real `presentationId` can open the drawer. */
  presentations?: Record<string, RadarIntelligencePresentation>;
  className?: string;
};

/**
 * "Today's Brief" — Dashboard V2 consolidation, the synthesis layer that
 * sits directly after "Portfolio Right Now" and directly before "What
 * Matters to You Today". Purely presentational: `brief` arrives already
 * fully composed by `buildDailyBrief()` (`daily-brief-helpers.ts`), called
 * once server-side in `page.tsx` from the SAME `whatMattersFindings`/
 * `backgroundIntelligence` every other section already has — this
 * component never fetches anything and never runs a second synthesis pass.
 *
 * Deliberately one calm elevated surface, not another grid of cards (Phase
 * 16) — a lead paragraph, up to `MAX_DAILY_BRIEF_HIGHLIGHTS` short rows, one
 * compact change-stats line, and an optional watch-next line. A highlight
 * with a real Radar presentation opens the shared `RadarIntelligenceDrawer`
 * (never a bespoke detail surface); one without a presentation but with a
 * real `href` is a plain link; one with neither is inert text.
 */
export function DailyBrief({ brief, presentations = {}, className }: DailyBriefProps) {
  const [selected, setSelected] = useState<RadarIntelligencePresentation | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleOpenDetail(presentationId: string) {
    const presentation = presentations[presentationId];
    if (!presentation) return;
    setSelected(presentation);
    setDrawerOpen(true);
  }

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
          Today&apos;s Brief
        </p>
        {brief.generatedAt && (
          <span className="text-muted-foreground text-[11px] font-medium">
            Updated {formatRelativeTime(brief.generatedAt)}
          </span>
        )}
      </div>

      <div className="border-border/50 bg-white/[0.02] flex flex-col gap-4 rounded-2xl border p-5">
        <p className="text-foreground text-base leading-relaxed font-semibold">{brief.lead}</p>

        {brief.highlights.length > 0 && (
          <ul className="flex flex-col gap-2">
            {brief.highlights.map((highlight) => {
              const isDrawerLink = highlight.presentationId !== null;
              const isPlainLink = !isDrawerLink && highlight.href !== null;
              return (
                <li key={highlight.id} className="flex items-start gap-2.5">
                  <span
                    className="bg-intelligence/70 mt-2 size-1 shrink-0 rounded-full"
                    aria-hidden="true"
                  />
                  {isDrawerLink ? (
                    <button
                      type="button"
                      onClick={() => handleOpenDetail(highlight.presentationId as string)}
                      className="group text-foreground/90 hover:text-foreground inline-flex flex-wrap items-center gap-1.5 text-left text-sm leading-relaxed"
                    >
                      <span>{highlight.text}</span>
                      <ArrowRight
                        className="text-intelligence size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </button>
                  ) : isPlainLink ? (
                    <Link
                      href={highlight.href as string}
                      className="group text-foreground/90 hover:text-foreground inline-flex flex-wrap items-center gap-1.5 text-sm leading-relaxed"
                    >
                      <span>{highlight.text}</span>
                      <ArrowRight
                        className="text-intelligence size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : (
                    <span className="text-foreground/90 text-sm leading-relaxed">
                      {highlight.text}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {(brief.sinceLastVisitLine || brief.watchNextLine) && (
          <div className="border-border/40 flex flex-col gap-2 border-t pt-4">
            {brief.sinceLastVisitLine && (
              <div className="flex flex-col gap-0.5">
                <p className="text-muted-foreground/80 text-[11px] font-semibold tracking-[0.1em] uppercase">
                  Since your last visit
                </p>
                <p className="text-foreground/80 flex flex-wrap items-baseline gap-x-2 text-sm">
                  {brief.sinceLastVisitLine}
                  {brief.opportunitiesLink && (
                    <Link href={brief.opportunitiesLink} className="text-intelligence font-semibold">
                      View opportunities
                    </Link>
                  )}
                </p>
              </div>
            )}
            {brief.watchNextLine && (
              <div className="flex flex-col gap-0.5">
                <p className="text-muted-foreground/80 text-[11px] font-semibold tracking-[0.1em] uppercase">
                  Wavjor is watching
                </p>
                <p className="text-foreground/80 text-sm">{brief.watchNextLine}</p>
              </div>
            )}
          </div>
        )}
      </div>

      <RadarIntelligenceDrawer
        presentation={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </section>
  );
}
