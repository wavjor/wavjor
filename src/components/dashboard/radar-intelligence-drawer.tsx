"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { cn, formatRelativeTime } from "@/lib/utils";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { buildConfidenceDisplay } from "@/features/human-action-engine/presentation";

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
 * Radar Intelligence Presentation V2 Phase 16 — the "Radar Detail" surface.
 * Answers the six primary-principle questions (what happened / why on
 * Radar / likely cause / why it matters / what to consider / what's next)
 * without the user ever leaving the Dashboard. Asset Detail (`assetHref`)
 * is deliberately secondary — a "view everything about this asset" link at
 * the bottom, never the only explanation surface.
 *
 * Purely presentational: `presentation` is already fully computed server-
 * side (`radar-intelligence-presentation.ts`, from already-persisted Radar
 * rows) — this component performs zero fetches, zero recomputation, and
 * never triggers the Global Scanner, Cause Attribution, or an AI provider.
 * Mirrors `intelligence-signal-drawer.tsx`'s Sheet pattern exactly.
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
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        {presentation && (
          <>
            <SheetHeader className="border-border/30 border-b">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-intelligence text-[11px] font-semibold tracking-[0.14em] uppercase">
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
            </SheetHeader>

            <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-6">
              {presentation.thesisTransitionLabel && (
                <p className="text-intelligence/90 text-sm font-medium">
                  {presentation.thesisTransitionLabel}
                </p>
              )}

              {presentation.humanAction && (
                <>
                  <Section title="What Wavjor suggests">
                    <div className="flex flex-col gap-2">
                      <span
                        className={cn(
                          "font-heading text-xl font-bold",
                          HUMAN_ACTION_TONE_TEXT_CLASS[presentation.humanAction.tone],
                        )}
                      >
                        {presentation.humanAction.label}
                      </span>
                      <span className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.14em] uppercase">
                        Based on: {presentation.humanAction.decisionBasisLabel}
                      </span>
                      <p className="text-foreground/90 text-sm leading-relaxed">
                        {presentation.humanAction.reason}
                      </p>
                      {presentation.humanAction.supportingReasons.length > 0 && (
                        <ConditionList items={presentation.humanAction.supportingReasons} />
                      )}
                      {presentation.humanAction.cautionReasons.length > 0 && (
                        <ul className="flex flex-col gap-1.5">
                          {presentation.humanAction.cautionReasons.map((text) => (
                            <li key={text} className="text-gold flex items-start gap-2 text-sm">
                              <span className="mt-1.5 size-1 shrink-0 rounded-full bg-current" aria-hidden="true" />
                              <span>{text}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-muted-foreground text-xs">
                        {buildConfidenceDisplay(presentation.humanAction).text}
                        {" · "}
                        {presentation.humanAction.urgencyLabel}
                      </p>
                    </div>
                  </Section>

                  {presentation.humanAction.whatWouldChange.length > 0 && (
                    <Section title="What would change this decision?">
                      <ConditionList items={presentation.humanAction.whatWouldChange} />
                    </Section>
                  )}

                  {presentation.humanAction.watchNext.length > 0 && (
                    <Section title="What Wavjor is watching">
                      <p className="text-foreground/90 text-sm leading-relaxed">
                        {presentation.humanAction.watchNext.join(" · ")}
                      </p>
                    </Section>
                  )}

                  {presentation.thesisHealth && (
                    <Section title="Thesis Health">
                      <p className="text-foreground/90 text-sm font-medium">
                        {presentation.thesisHealth.label}
                      </p>
                    </Section>
                  )}
                </>
              )}

              <Section title="Why Wavjor detected this">
                <p className="text-foreground/90 text-sm leading-relaxed">
                  {presentation.whyOnRadar}
                </p>
              </Section>

              {presentation.evidenceSummary.length > 0 && (
                <Section title="Evidence">
                  <ul className="flex flex-col gap-2">
                    {presentation.evidenceSummary.map((item) => (
                      <li key={`${item.label}-${item.detail}`} className="flex flex-col gap-0.5">
                        <span className="text-foreground/90 text-sm font-medium">{item.label}</span>
                        <span className="text-muted-foreground text-xs leading-relaxed">
                          {item.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {presentation.contradictions.length > 0 && (
                <Section title="Contradicting evidence">
                  <ConditionList items={presentation.contradictions} />
                </Section>
              )}

              <Section title="News / Catalyst">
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
                            className="text-intelligence font-semibold"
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
              </Section>

              <Section title="Why it matters to you">
                <div className="flex flex-col gap-1.5">
                  <p className="text-foreground/90 text-sm leading-relaxed">
                    {presentation.personalRelevance?.explanation ??
                      "Wavjor has not yet evaluated how this relates to you."}
                  </p>
                  {presentation.personalRelevance?.riskAlignmentLabel && (
                    <p className="text-gold text-xs font-medium">
                      {presentation.personalRelevance.riskAlignmentLabel}
                    </p>
                  )}
                </div>
              </Section>

              {/* Action-First UX V1 Phase 17 — technical guidance stays available,
                  never deleted, but demoted below the Human Action sections above.
                  A normal user sees "What Wavjor suggests"; this is the "advanced
                  details" layer for anyone who wants the underlying signal. */}
              <Section title="Technical details">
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

                  {!presentation.humanAction && presentation.watchNext.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                        Wavjor is watching
                      </span>
                      <p className="text-foreground/90 text-sm leading-relaxed">
                        {presentation.watchNext.join(" · ")}
                      </p>
                    </div>
                  )}
                </div>
              </Section>

              {presentation.assetHref && (
                <Link
                  href={presentation.assetHref}
                  className={cn(
                    "text-intelligence group mt-1 inline-flex items-center gap-1.5 text-sm font-semibold",
                  )}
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
        )}
      </SheetContent>
    </Sheet>
  );
}
