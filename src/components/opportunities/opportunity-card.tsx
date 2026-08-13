import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { OpportunityItem } from "@/features/opportunities/types";

/**
 * One reusable Opportunities card — the same `RadarIntelligencePresentation`
 * every Dashboard Radar/While You Were Away/Watching card already reads,
 * just given room for the fuller Phase 10 layout (cause, personal
 * relevance, both scores, watch-next) a Dashboard summary card doesn't have
 * space for. `featured` only changes visual weight, never the underlying
 * copy logic — there is exactly one presentation truth for a situation
 * everywhere it appears.
 */
export function OpportunityCard({
  item,
  featured = false,
  onOpenDetail,
}: {
  item: OpportunityItem;
  featured?: boolean;
  onOpenDetail: () => void;
}) {
  const { presentation } = item;
  const symbol = presentation.symbol ?? "Market";
  const relevance = presentation.personalRelevance;
  const isRiskMismatch = relevance?.riskAlignmentLabel !== null && relevance !== null;

  return (
    <div
      className={cn(
        "group border-border/50 hover:border-opportunity/25 hover:shadow-edge-opportunity relative flex h-full flex-col gap-3 rounded-2xl border bg-white/[0.02] p-5 duration-300 hover:-translate-y-0.5 hover:bg-white/[0.035]",
        featured && "border-opportunity/30 bg-white/[0.03]",
      )}
    >
      {featured && (
        <span className="text-opportunity absolute -top-2.5 left-5 rounded-full bg-[#0a0e14] px-2 text-[10px] font-bold tracking-[0.14em] uppercase">
          Featured opportunity
        </span>
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-intelligence text-[11px] font-semibold tracking-[0.14em] uppercase">
            {symbol}
          </span>
          {presentation.thesisLabel && (
            <Badge variant="signal" className="shrink-0">
              {presentation.thesisLabel}
            </Badge>
          )}
          {relevance && (
            <Badge variant="outline" className="shrink-0">
              {relevance.label}
            </Badge>
          )}
        </div>
        {presentation.thesisTransitionLabel && (
          <span className="text-muted-foreground shrink-0 text-[10px] font-semibold tracking-wide uppercase">
            {presentation.thesisTransitionLabel}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2">
        <p className="text-foreground text-base leading-snug font-semibold">
          {presentation.whatHappened}
        </p>

        {presentation.cause && (
          <p className="text-muted-foreground/80 text-xs">
            <span className="font-medium">{presentation.cause.label}</span>
            {presentation.cause.summary ? ` — ${presentation.cause.summary}` : ""}
          </p>
        )}

        {relevance && (
          <p className="text-muted-foreground text-sm leading-relaxed">{relevance.explanation}</p>
        )}

        {isRiskMismatch && (
          <p className="text-gold text-xs font-medium">{relevance!.riskAlignmentLabel}</p>
        )}
      </div>

      {presentation.decisionGuidance && (
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
            Wavjor suggests
          </span>
          <span className="text-intelligence text-sm font-semibold">
            {presentation.decisionGuidance.label}
          </span>
        </div>
      )}

      {(presentation.setupQuality || presentation.actionConfidence) && (
        <div className="flex items-center gap-4 text-xs">
          {presentation.setupQuality && (
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground/70 text-[10px] tracking-wide uppercase">
                Setup Quality
              </span>
              <span className="text-foreground font-semibold">
                {presentation.setupQuality.score}/100
              </span>
            </div>
          )}
          {presentation.actionConfidence && (
            <div className="flex flex-col gap-0.5">
              <span className="text-muted-foreground/70 text-[10px] tracking-wide uppercase">
                Action Confidence
              </span>
              <span className="text-foreground font-semibold">
                {presentation.actionConfidence.score}/100
              </span>
            </div>
          )}
        </div>
      )}

      {presentation.watchNext.length > 0 && (
        <p className="text-muted-foreground/70 text-xs">
          Watching: {presentation.watchNext.join(" · ")}
        </p>
      )}

      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button
          type="button"
          onClick={onOpenDetail}
          className="group/cta text-intelligence inline-flex items-center gap-1.5 text-sm font-semibold"
        >
          Why Wavjor thinks this
          <ArrowRight
            className="size-3.5 shrink-0 transition-transform duration-200 group-hover/cta:translate-x-1"
            aria-hidden="true"
          />
        </button>
        {presentation.assetHref && (
          <Link
            href={presentation.assetHref}
            className="text-muted-foreground hover:text-foreground text-xs font-medium"
          >
            View asset
          </Link>
        )}
      </div>
    </div>
  );
}
