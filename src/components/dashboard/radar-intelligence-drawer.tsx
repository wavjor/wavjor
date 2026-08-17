"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { FreshnessBadge } from "@/components/decision/freshness-badge";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { confidenceText } from "@/components/dashboard/human-action-confidence-text";

/**
 * Part 5 §6/§7 — calm, non-alarming color mapping. Only THESIS_INVALIDATING
 * (a real threat to a key assumption) reads as urgent (`loss`); WEAKENING is
 * shown but deliberately not alarmed the same way, matching this drawer's
 * existing `cautionReasons` restraint elsewhere.
 */
const THESIS_IMPACT_BADGE_VARIANT: Record<string, "profit" | "loss" | "outline"> = {
  THESIS_SUPPORTING: "profit",
  THESIS_WEAKENING: "outline",
  THESIS_INVALIDATING: "loss",
  NEUTRAL: "outline",
  INSUFFICIENT_EVIDENCE: "outline",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        {title}
      </p>
      {children}
    </div>
  );
}

function ConditionList({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((item) => (
        <li key={item} className="text-muted-foreground flex items-start gap-2 text-sm">
          <span
            className="bg-muted-foreground/50 mt-1.5 size-1 shrink-0 rounded-full"
            aria-hidden="true"
          />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Final Design Implementation Pass — the drawer's own honest "why is this
 * stale" sentence. Never a new fact: `observedAt`/`symbol` are the same
 * fields the freshness state itself was derived from (`action-freshness.ts`),
 * this only phrases the STALE/VERY_STALE case in words instead of leaving
 * the badge to speak for itself. Mirrors `opportunity-card.tsx`'s own
 * inline stale sentence.
 */
function staleExplanation(observedAt: string): string {
  return `Last confirmed ${formatRelativeTime(observedAt)} — Wavjor hasn't seen enough fresh activity to revalidate this yet.`;
}

/**
 * Radar Intelligence Presentation V2 Phase 16, restructured by the Final
 * Design Implementation Pass into the spec's exactly-4 conceptual blocks:
 * DECISION / WHAT WAVJOR IS WATCHING / YOUR POSITION / DETAILS (collapsed by
 * default). Block CONTENT is unchanged from the previous version — every
 * field still comes straight from the already-computed `presentation`, this
 * only regroups and reorders how it's presented. `YOUR POSITION`'s priority
 * (rendered right after DECISION vs. later, near DETAILS) varies by whether
 * the situation is a real held position (`personalRelevance.relevanceClass
 * === "DIRECTLY_AFFECTS_YOU"`) — an owned asset's position facts matter more
 * to a SELL/REDUCE decision than an unowned asset's do to a BUY/WATCH one.
 *
 * Purely presentational: `presentation` is already fully computed server-
 * side — this component performs zero fetches, zero recomputation, and
 * never triggers the Global Scanner, Cause Attribution, or an AI provider.
 */
export function RadarIntelligenceDrawer({
  presentation,
  open,
  onOpenChange,
}: {
  presentation: RadarIntelligencePresentation | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="radar-intelligence-drawer"
        className="w-full sm:w-[38vw] sm:max-w-xl sm:min-w-[420px]"
      >
        {presentation && (
          <DrawerBody
            presentation={presentation}
            detailsOpen={detailsOpen}
            setDetailsOpen={setDetailsOpen}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({
  presentation,
  detailsOpen,
  setDetailsOpen,
}: {
  presentation: RadarIntelligencePresentation;
  detailsOpen: boolean;
  setDetailsOpen: (fn: (value: boolean) => boolean) => void;
}) {
  const tAction = useTranslations("humanAction");
  const tBasis = useTranslations("decisionBasis");
  const t = useTranslations("dashboard");
  const tBand = useTranslations("confidenceBand");
  const tUrgency = useTranslations("urgency");
  const tThesisImpact = useTranslations("thesisImpact");
  const owned = presentation.personalRelevance?.relevanceClass === "DIRECTLY_AFFECTS_YOU";
  const watchNextItems = presentation.humanAction?.watchNext.length
    ? presentation.humanAction.watchNext
    : presentation.watchNext;

  const decisionBlock = (
    <Section title="Decision">
      {presentation.humanAction ? (
        <div className="flex flex-col gap-2">
          <span
            className={cn(
              "font-heading text-xl font-bold",
              HUMAN_ACTION_TONE_TEXT_CLASS[presentation.humanAction.tone],
            )}
          >
            {tAction(presentation.humanAction.action)}
          </span>
          <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
            {t("basedOn", { basis: tBasis(presentation.humanAction.decisionBasis) })}
          </span>
          <p className="text-foreground/90 text-sm leading-relaxed">
            {presentation.humanAction.reason}
          </p>
          {presentation.humanAction.stabilityHeld && (
            <p className="text-muted-foreground/70 text-xs">
              {t("stabilityUnchanged")}
            </p>
          )}
          {presentation.humanAction.supportingReasons.length > 0 && (
            <ConditionList items={presentation.humanAction.supportingReasons} />
          )}
          {presentation.humanAction.cautionReasons.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {presentation.humanAction.cautionReasons.map((text) => (
                <li key={text} className="text-action-wait flex items-start gap-2 text-sm">
                  <span
                    className="mt-1.5 size-1 shrink-0 rounded-full bg-current"
                    aria-hidden="true"
                  />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground text-xs">
            {confidenceText(presentation.humanAction, t, tBand)}
            {" · "}
            {tUrgency(presentation.humanAction.urgency)}
          </p>
          {presentation.actionFreshness && presentation.lastEvaluatedAt && (
            <FreshnessBadge
              state={presentation.actionFreshness.state}
              observedAt={presentation.lastEvaluatedAt}
              explanation={staleExplanation(presentation.lastEvaluatedAt)}
            />
          )}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Wavjor has not yet formed a decision for this situation.
        </p>
      )}
    </Section>
  );

  const watchingBlock = (
    <Section title="What Wavjor is watching">
      <div className="flex flex-col gap-4">
        {presentation.humanAction && presentation.humanAction.whatWouldChange.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              What would change this decision?
            </span>
            <ConditionList items={presentation.humanAction.whatWouldChange} />
          </div>
        )}

        {watchNextItems.length > 0 && (
          <p className="text-foreground/90 text-sm leading-relaxed">{watchNextItems.join(" · ")}</p>
        )}

        {presentation.thesisHealth && (
          <p className="text-foreground/90 text-sm font-medium">
            {presentation.thesisHealth.label}
          </p>
        )}

        <p className="text-muted-foreground text-sm leading-relaxed">{presentation.whyOnRadar}</p>

        {presentation.evidenceSummary.length > 0 && (
          <ul className="flex flex-col gap-2">
            {presentation.evidenceSummary.map((item) => (
              <li key={`${item.label}-${item.detail}`} className="flex flex-col gap-0.5">
                <span className="text-foreground/90 text-sm font-medium">{item.label}</span>
                <span className="text-muted-foreground text-xs leading-relaxed">{item.detail}</span>
              </li>
            ))}
          </ul>
        )}

        {presentation.contradictions.length > 0 && (
          <ConditionList items={presentation.contradictions} />
        )}

        {presentation.cause ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-foreground text-sm font-semibold">
              {presentation.cause.label}
            </span>
            {presentation.cause.whatHappened && (
              <p className="text-foreground/90 text-sm leading-relaxed">
                {presentation.cause.whatHappened}
              </p>
            )}
            {presentation.cause.whyItMatters && (
              <p className="text-muted-foreground text-sm leading-relaxed">
                {presentation.cause.whyItMatters}
              </p>
            )}
            {!presentation.cause.whatHappened && (
              <p className="text-foreground/90 text-sm leading-relaxed">
                {presentation.cause.summary}
              </p>
            )}
            {presentation.cause.thesisImpact && (
              <Badge
                variant={THESIS_IMPACT_BADGE_VARIANT[presentation.cause.thesisImpact]}
                data-testid="thesis-impact-badge"
                data-thesis-impact={presentation.cause.thesisImpact}
                className="w-fit"
              >
                {tThesisImpact(presentation.cause.thesisImpact)}
              </Badge>
            )}
            {presentation.cause.dataQuality === "MINIMAL" && (
              <p className="text-muted-foreground/70 text-xs italic">
                News may be relevant here, but Wavjor has not verified a specific source for it.
              </p>
            )}
            {(presentation.cause.source || presentation.cause.publishedAt) && (
              <p className="text-muted-foreground/70 flex flex-wrap items-center gap-x-1.5 text-xs">
                {presentation.cause.source && <span>{presentation.cause.source}</span>}
                {presentation.cause.publishedAt && (
                  <span>{formatRelativeTime(presentation.cause.publishedAt)}</span>
                )}
                {presentation.cause.sourceUrl && (
                  <a
                    href={presentation.cause.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary font-semibold"
                  >
                    Read original source
                  </a>
                )}
              </p>
            )}
            {presentation.cause.confidenceScore !== null && (
              <p className="text-muted-foreground/70 text-xs">
                {presentation.cause.confidenceScore}/100 confidence
              </p>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">
            Wavjor has not yet evaluated a cause for this situation.
          </p>
        )}
      </div>
    </Section>
  );

  const positionBlock = (
    <Section title="Your position">
      <div className="flex flex-col gap-1.5">
        <p className="text-foreground/90 text-sm leading-relaxed">
          {presentation.personalRelevance?.explanation ??
            "Wavjor has not yet evaluated how this relates to you."}
        </p>
        {presentation.personalRelevance?.riskAlignmentLabel && (
          <p className="text-action-wait text-xs font-medium">
            {presentation.personalRelevance.riskAlignmentLabel}
          </p>
        )}
      </div>
    </Section>
  );

  const detailsBlock = (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setDetailsOpen((value) => !value)}
        aria-expanded={detailsOpen}
        className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1.5 text-xs font-semibold tracking-[0.14em] uppercase transition-colors"
      >
        Details
        <ChevronDown
          className={cn("size-3.5 transition-transform", detailsOpen && "rotate-180")}
          aria-hidden="true"
        />
      </button>

      {detailsOpen && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
              Technical signal
            </span>
            <span className="font-heading text-foreground text-base font-semibold">
              {presentation.decisionGuidance?.label ?? "Not yet evaluated"}
            </span>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {presentation.decisionGuidance?.explanation ??
                "Wavjor has not yet evaluated guidance for this situation."}
            </p>
          </div>

          {(presentation.setupQuality || presentation.actionConfidence) && (
            <div className="flex items-center gap-4">
              {presentation.setupQuality && (
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                    Setup quality
                  </span>
                  <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
                    {presentation.setupQuality.score}/100
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {presentation.setupQuality.label}
                  </span>
                </div>
              )}
              {presentation.setupQuality && presentation.actionConfidence && (
                <div className="bg-border/40 h-10 w-px" aria-hidden="true" />
              )}
              {presentation.actionConfidence && (
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                    Action confidence
                  </span>
                  <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
                    {presentation.actionConfidence.score}/100
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {presentation.actionConfidence.label}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
              What would confirm this?
            </span>
            <ConditionList items={presentation.confirmationConditions} />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
              What would invalidate this?
            </span>
            <ConditionList items={presentation.invalidationConditions} />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <SheetHeader className="border-border/30 border-b">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-primary text-[11px] font-semibold tracking-[0.14em] uppercase">
            {presentation.symbol ?? "Market"}
          </span>
          {presentation.thesisLabel && (
            <Badge variant="signal" className="shrink-0">
              {presentation.thesisLabel}
            </Badge>
          )}
          {presentation.personalRelevance && (
            <Badge variant="outline" className="shrink-0">
              {presentation.personalRelevance.label}
            </Badge>
          )}
        </div>
        <SheetTitle>{presentation.whatHappened}</SheetTitle>
        <p className="text-muted-foreground/70 text-[11px]">
          Observed {formatRelativeTime(presentation.observedAt)} ·{" "}
          {presentation.freshnessLabel.toLowerCase()} evidence
        </p>
        {presentation.thesisTransitionLabel && (
          <p className="text-primary/90 text-sm font-medium">
            {presentation.thesisTransitionLabel}
          </p>
        )}
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-6">
        {decisionBlock}
        {owned ? positionBlock : watchingBlock}
        {owned ? watchingBlock : positionBlock}
        {detailsBlock}

        {presentation.assetHref && (
          <Link
            href={presentation.assetHref}
            className="text-primary group mt-1 inline-flex items-center gap-1.5 text-sm font-semibold"
          >
            View {presentation.symbol} asset details
            <ArrowRight
              className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </Link>
        )}
      </div>
    </>
  );
}
