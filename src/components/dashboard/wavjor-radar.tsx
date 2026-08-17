"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import type { RadarCandidate } from "@/components/dashboard/wavjor-radar-helpers";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { confidenceText } from "@/components/dashboard/human-action-confidence-text";

function RadarCard({
  candidate,
  presentation,
  index,
  onOpenDetail,
}: {
  candidate: RadarCandidate;
  presentation: RadarIntelligencePresentation | null;
  index: number;
  onOpenDetail: (presentation: RadarIntelligencePresentation) => void;
}) {
  const tAction = useTranslations("humanAction");
  const tBasis = useTranslations("decisionBasis");
  const t = useTranslations("dashboard");
  const tBand = useTranslations("confidenceBand");
  const accentClass =
    candidate.source === "brain-opportunity" ? "text-opportunity" : "text-intelligence";

  return (
    <div
      style={{ animationDelay: `${index * 80}ms` }}
      className="group animate-in fade-in slide-in-from-bottom-1 border-border/50 hover:border-opportunity/25 hover:shadow-edge-opportunity relative flex h-full flex-col gap-3 rounded-2xl border bg-white/[0.02] p-5 duration-300 hover:-translate-y-0.5 hover:bg-white/[0.035]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn("text-[11px] font-semibold tracking-[0.14em] uppercase", accentClass)}
          >
            {candidate.symbol ?? "Market"}
          </span>
          {candidate.thesisLabel && (
            <Badge variant="signal" className="shrink-0">
              {candidate.thesisLabel}
            </Badge>
          )}
        </div>
        <span className="text-muted-foreground shrink-0 text-[10px] font-semibold tracking-wide uppercase">
          {candidate.significanceLabel}
        </span>
      </div>

      {presentation?.humanAction && (
        <div className="flex flex-col gap-1">
          <p className={cn("font-heading text-lg leading-tight font-bold", HUMAN_ACTION_TONE_TEXT_CLASS[presentation.humanAction.tone])}>
            {tAction(presentation.humanAction.action)}
          </p>
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
            {t("basedOn", { basis: tBasis(presentation.humanAction.decisionBasis) })}
          </span>
          <p className="text-foreground/85 text-sm leading-relaxed">{presentation.humanAction.reason}</p>
          {presentation.recentTransition && (
            <p className="text-muted-foreground/80 text-xs">
              Changed from {presentation.recentTransition.subheadline.split(" → ")[0]}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-1 flex-col gap-1.5">
        <p className="text-foreground text-base leading-snug font-semibold">{candidate.headline}</p>
        <p className="text-muted-foreground text-sm leading-relaxed">{candidate.relevanceReason}</p>
        {candidate.causeLabel && (
          <p className="text-muted-foreground/80 text-xs">{candidate.causeLabel}</p>
        )}
        {candidate.riskMismatchLabel && (
          <p className="text-gold text-xs font-medium">{candidate.riskMismatchLabel}</p>
        )}
        {candidate.trustCaveat && (
          <p className="text-muted-foreground/70 text-xs italic">{candidate.trustCaveat}</p>
        )}
      </div>

      {presentation?.humanAction ? (
        <div className="flex flex-col gap-1">
          {presentation.humanAction.watchNext.length > 0 && (
            <p className="text-muted-foreground/70 text-xs">
              Watching: {presentation.humanAction.watchNext.join(" · ")}
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {confidenceText(presentation.humanAction, t, tBand)}
          </p>
        </div>
      ) : (
        <>
          {candidate.actionLabel && (
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
                Wavjor suggests
              </span>
              <span className={cn("text-sm font-semibold", accentClass)}>{candidate.actionLabel}</span>
            </div>
          )}

          {presentation && (presentation.setupQuality || presentation.actionConfidence) && (
            <div className="flex items-center gap-3 text-xs">
              {presentation.setupQuality && (
                <span className="text-muted-foreground">
                  Setup {presentation.setupQuality.score}/100
                </span>
              )}
              {presentation.actionConfidence && (
                <span className="text-muted-foreground">
                  Confidence {presentation.actionConfidence.score}/100
                </span>
              )}
            </div>
          )}

          {presentation && presentation.watchNext.length > 0 && (
            <p className="text-muted-foreground/70 text-xs">
              Watching: {presentation.watchNext.join(" · ")}
            </p>
          )}
        </>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        {presentation ? (
          <button
            type="button"
            onClick={() => onOpenDetail(presentation)}
            className={cn(
              "group/cta inline-flex items-center gap-1.5 text-sm font-semibold",
              accentClass,
            )}
          >
            Why Wavjor thinks this
            <ArrowRight
              className="size-3.5 shrink-0 transition-transform duration-200 group-hover/cta:translate-x-1"
              aria-hidden="true"
            />
          </button>
        ) : candidate.href ? (
          <Link
            href={candidate.href}
            className={cn(
              "group/cta inline-flex items-center gap-1.5 text-sm font-semibold",
              accentClass,
            )}
          >
            {candidate.ctaLabel}
            <ArrowRight
              className="size-3.5 shrink-0 transition-transform duration-200 group-hover/cta:translate-x-1"
              aria-hidden="true"
            />
          </Link>
        ) : (
          <span className="text-muted-foreground text-sm font-semibold">{candidate.ctaLabel}</span>
        )}
        {presentation && candidate.href && (
          <Link
            href={candidate.href}
            className="text-muted-foreground hover:text-foreground text-xs font-medium"
          >
            View asset
          </Link>
        )}
      </div>
    </div>
  );
}

const GRID_CLASS_FOR_TWO = "grid grid-cols-1 gap-5 sm:grid-cols-2";

/**
 * "Wavjor Radar" — an exploratory "what's worth a closer look" surface,
 * deliberately distinct from "What Matters to You Today"'s risk/importance
 * framing (no risk color, no priority badge — a small significance label
 * and a restrained cyan/purple accent instead). `candidates` is already
 * fully selected/capped/deduplicated by `wavjor-radar-helpers.ts`'s
 * `buildRadarCandidates()` before this component ever sees it — server-
 * computed once in `page.tsx` from the SAME Background Intelligence + Brain
 * results every other Dashboard section already reads.
 *
 * Radar Intelligence Presentation V2 — a Client Component (only) for the
 * "Why Wavjor thinks this" detail drawer, following the exact
 * `IntelligenceSurface`/`IntelligenceSignalDrawer` pattern already
 * established elsewhere on this Dashboard: `presentations` is looked up
 * once per candidate at render time, zero client fetch, zero second engine
 * run — the drawer only ever renders what `page.tsx` already computed
 * server-side.
 */
export function WavjorRadar({
  candidates,
  presentations,
  className,
}: {
  candidates: RadarCandidate[];
  presentations: Record<string, RadarIntelligencePresentation>;
  className?: string;
}) {
  const [selected, setSelected] = useState<RadarIntelligencePresentation | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleOpenDetail(presentation: RadarIntelligencePresentation) {
    setSelected(presentation);
    setDrawerOpen(true);
  }

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
            Wavjor Radar
          </p>
          <p className="text-foreground/80 text-sm leading-relaxed">
            Developments worth a closer look.
          </p>
        </div>
        <Link
          href="/opportunities"
          className="text-intelligence shrink-0 text-sm font-semibold whitespace-nowrap"
        >
          View all opportunities
        </Link>
      </div>

      {candidates.length === 0 ? (
        <div className="border-border/40 flex items-center gap-2.5 border-t pt-4">
          <span
            className="relative flex size-1.5 shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <span className="bg-muted-foreground/40 absolute inset-0 rounded-full blur-[1px]" />
            <span className="bg-muted-foreground/60 relative inline-flex size-1.5 rounded-full" />
          </span>
          <p className="text-muted-foreground text-sm leading-relaxed">
            No new developments stand out right now — Wavjor is continuing to watch.
          </p>
        </div>
      ) : candidates.length === 1 ? (
        <div className="max-w-2xl">
          <RadarCard
            candidate={candidates[0]}
            presentation={
              candidates[0].presentationId
                ? (presentations[candidates[0].presentationId] ?? null)
                : null
            }
            index={0}
            onOpenDetail={handleOpenDetail}
          />
        </div>
      ) : (
        <div className={GRID_CLASS_FOR_TWO}>
          {candidates.map((candidate, index) => (
            <RadarCard
              key={candidate.id}
              candidate={candidate}
              presentation={
                candidate.presentationId ? (presentations[candidate.presentationId] ?? null) : null
              }
              index={index}
              onOpenDetail={handleOpenDetail}
            />
          ))}
        </div>
      )}

      <RadarIntelligenceDrawer
        presentation={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </section>
  );
}
