"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { OpportunityItem } from "@/features/opportunities/types";
import type { PersonalRelevancePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { confidenceText } from "@/components/dashboard/human-action-confidence-text";
import { formatRelativeTime } from "@/lib/utils";

/**
 * Opportunities Quality/UX V1 — a compact "why it's outside your holdings"
 * line for Early Signal cards, standing in for the full sentence
 * (`relevance.explanation`) Primary cards still show in full. Never a new
 * interpretation — every branch restates the same `relevanceClass` the
 * badge beside it already names, just shorter. `DIRECTLY_AFFECTS_YOU` keeps
 * its full sentence even when compact — a real personal holding stays
 * worth the extra words regardless of tier.
 */
function compactRelevanceLine(relevance: PersonalRelevancePresentation): string {
  switch (relevance.relevanceClass) {
    case "BROADER_OPPORTUNITY":
      return "Outside your portfolio and watchlist.";
    case "RELEVANT_TO_YOU":
      return "On your watchlist.";
    case "MARKET_WIDE":
      return "Market-wide development.";
    case "DIRECTLY_AFFECTS_YOU":
      return relevance.explanation;
  }
}

/**
 * One reusable Opportunities card — the same `RadarIntelligencePresentation`
 * every Dashboard Radar/While You Were Away/Watching card already reads.
 * `featured` only changes visual weight; `compact` (Early Signal tier)
 * shortens the cause/relevance/watch-next lines to reduce templated-feeling
 * repetition across many similar low-evidence cards while keeping every
 * fact truthful — full detail always remains one click away in the drawer.
 * There is exactly one presentation truth for a situation everywhere it
 * appears; compact mode trims which parts of that truth are pre-rendered,
 * never invents or omits a fact silently.
 */
export function OpportunityCard({
  item,
  featured = false,
  compact = false,
  onOpenDetail,
}: {
  item: OpportunityItem;
  featured?: boolean;
  compact?: boolean;
  onOpenDetail: () => void;
}) {
  const tAction = useTranslations("humanAction");
  const tBasis = useTranslations("decisionBasis");
  const t = useTranslations("dashboard");
  const tBand = useTranslations("confidenceBand");
  const { presentation } = item;
  const symbol = presentation.symbol ?? "Market";
  const relevance = presentation.personalRelevance;
  const isRiskMismatch = relevance?.riskAlignmentLabel !== null && relevance !== null;
  // Opportunities staleness audit Part B — a STALE/VERY_STALE action must
  // never render identically to a freshly-evaluated one: this is the ONLY
  // place that distinction is surfaced, never folded into `reason` itself.
  const isStaleAction =
    presentation.actionFreshness?.state === "STALE" ||
    presentation.actionFreshness?.state === "VERY_STALE";

  return (
    <div
      data-testid={featured ? "opportunity-featured-card" : "opportunity-card"}
      data-symbol={presentation.symbol ?? "market"}
      className={cn(
        "group border-border/50 hover:border-opportunity/25 hover:shadow-edge-opportunity relative flex h-full flex-col gap-3 rounded-2xl border bg-white/[0.02] duration-300 hover:-translate-y-0.5 hover:bg-white/[0.035]",
        compact ? "p-4" : "p-5",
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
          {item.fusedSignalCount > 1 && (
            <Badge variant="outline" className="shrink-0 text-[10px]">
              {item.fusedSignalCount} signals
            </Badge>
          )}
        </div>
        {presentation.thesisTransitionLabel && (
          <span className="text-muted-foreground shrink-0 text-[10px] font-semibold tracking-wide uppercase">
            {presentation.thesisTransitionLabel}
          </span>
        )}
      </div>

      {presentation.humanAction && (
        <div className="flex flex-col gap-1">
          <p
            className={cn(
              "font-heading leading-tight font-bold",
              compact ? "text-base" : "text-lg",
              HUMAN_ACTION_TONE_TEXT_CLASS[presentation.humanAction.tone],
            )}
          >
            {tAction(presentation.humanAction.action)}
          </p>
          {!compact && (
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
              {t("basedOn", { basis: tBasis(presentation.humanAction.decisionBasis) })}
            </span>
          )}
          <p className="text-foreground/85 text-sm leading-relaxed">
            {presentation.humanAction.reason}
          </p>
          {presentation.humanAction.stabilityHeld && (
            <p className="text-muted-foreground/70 text-xs">
              {t("stabilityUnchanged")}
            </p>
          )}
          {isStaleAction && presentation.lastEvaluatedAt && (
            <p className="text-gold text-xs font-medium">
              Last confirmed {formatRelativeTime(presentation.lastEvaluatedAt)} — Wavjor hasn&apos;t
              seen enough fresh activity to revalidate this yet.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-1 flex-col gap-2">
        <p
          className={cn(
            "text-foreground leading-snug font-semibold",
            compact ? "text-sm" : "text-base",
          )}
        >
          {presentation.whatHappened}
        </p>

        {presentation.cause && (
          <p className="text-muted-foreground/80 text-xs">
            <span className="font-medium">{presentation.cause.label}</span>
            {/* News Intelligence V2 — prefer the neutral, deterministic
                whatHappened phrase over the source's own (possibly
                sensational) headline text; summary remains the honest
                fallback when no driver-type phrase exists (Phase 6/24). */}
            {!compact && (presentation.cause.whatHappened ?? presentation.cause.summary)
              ? ` — ${presentation.cause.whatHappened ?? presentation.cause.summary}`
              : ""}
          </p>
        )}

        {relevance && (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {compact ? compactRelevanceLine(relevance) : relevance.explanation}
          </p>
        )}

        {isRiskMismatch && (
          <p className="text-gold text-xs font-medium">{relevance!.riskAlignmentLabel}</p>
        )}

        {item.cautionSignals.length > 0 && (
          <p className="text-gold text-xs font-medium">
            {item.cautionSignals.length === 1
              ? "A conflicting signal exists for this symbol — see “Why Wavjor thinks this.”"
              : `${item.cautionSignals.length} conflicting signals exist for this symbol — see “Why Wavjor thinks this.”`}
          </p>
        )}
      </div>

      {presentation.humanAction ? (
        <div className="flex flex-col gap-1">
          {presentation.humanAction.watchNext.length > 0 && (
            <p className="text-muted-foreground/70 text-xs">
              Watching:{" "}
              {compact
                ? presentation.humanAction.watchNext[0]
                : presentation.humanAction.watchNext.join(" · ")}
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {confidenceText(presentation.humanAction, t, tBand)}
          </p>
        </div>
      ) : (
        <>
          {presentation.decisionGuidance && (
            <div className="flex flex-col gap-0.5">
              {!compact && (
                <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
                  Wavjor suggests
                </span>
              )}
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
              Watching: {compact ? presentation.watchNext[0] : presentation.watchNext.join(" · ")}
            </p>
          )}
        </>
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
