"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  explainBrainFindingAction,
  explainIntelligenceStoryAction,
} from "@/features/ai-analysis/actions";
import { getAiDisclaimer } from "@/features/ai-analysis/types";
import { describeMemoryBadges } from "@/features/memory-engine/dashboard-badges";
import { KIND_COLOR, KIND_ICON, KIND_LABEL } from "@/components/dashboard/intelligence-kind-meta";
import { ResearchPanel } from "@/components/dashboard/research-panel";
import { ReasoningPanel } from "@/components/dashboard/reasoning-panel";
import type { IntelligenceFinding } from "@/components/dashboard/intelligence-types";

function isPriorityBand(value: string): value is "HIGH" | "MEDIUM" | "LOW" {
  return value === "HIGH" || value === "MEDIUM" || value === "LOW";
}

/**
 * Section 17 — clicking an insight keeps the user in context instead of
 * navigating away. Every deterministic field (headline, "why Wavjor surfaced
 * this," evidence, confidence, supporting-signal count, and — for a
 * conflict finding — both real sides) always renders immediately from
 * `finding` alone; the drawer is fully usable with zero AI involvement.
 *
 * AI explanation is a separate, optional, user-triggered action (a button,
 * not an on-open fetch) — matching this app's established "explicit
 * generation only, never automatic" cost discipline already used by
 * `MetricExplainButton` (`components/ai/metric-explain-button.tsx`). A plain
 * story routes through `explainIntelligenceStoryAction`; a compound/conflict
 * Brain finding routes through `explainBrainFindingAction` — both return the
 * same `AiExplanation` shape and render identically here.
 */
export function IntelligenceSignalDrawer({
  finding,
  open,
  onOpenChange,
}: {
  finding: IntelligenceFinding | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const Icon = finding ? KIND_ICON[finding.kind] : Sparkles;
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiProvider, setAiProvider] = useState<"deterministic" | "openai" | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  const [hasRequestedAi, setHasRequestedAi] = useState(false);

  // Reset AI state whenever the drawer targets a different finding (or
  // closes) — never carries a stale explanation over to the next finding,
  // and never auto-fetches for the new one either.
  useEffect(() => {
    setAiExplanation(null);
    setAiProvider(null);
    setAiError(null);
    setIsExplaining(false);
    setHasRequestedAi(false);
  }, [finding?.id, open]);

  async function handleExplainWithAi() {
    if (!finding || hasRequestedAi) return;
    setHasRequestedAi(true);
    setIsExplaining(true);
    setAiError(null);
    const priorityBand = isPriorityBand(finding.badge) ? finding.badge : "MEDIUM";

    const result =
      finding.findingKind === "story"
        ? await explainIntelligenceStoryAction({
            headline: finding.description,
            summary: finding.detail ?? finding.description,
            evidence: finding.evidence,
            priorityBand,
          })
        : await explainBrainFindingAction({
            kind: finding.findingKind,
            headline: finding.description,
            summary: finding.detail ?? finding.description,
            evidence: finding.evidence,
            confidence: finding.confidence,
            priorityBand,
          });

    if ("error" in result) {
      setAiError(result.error);
    } else {
      setAiExplanation(result.explanation.explanation);
      setAiProvider(result.explanation.provider);
    }
    setIsExplaining(false);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        {finding && (
          <>
            <SheetHeader className="border-border/30 border-b">
              <span
                className={cn(
                  "flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase",
                  KIND_COLOR[finding.kind],
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {KIND_LABEL[finding.kind]}
              </span>
              <SheetTitle>{finding.title}</SheetTitle>
            </SheetHeader>

            <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-6">
              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
                  What Wavjor found
                </p>
                <p className="text-foreground/90 text-sm leading-relaxed">
                  {finding.detail ?? finding.description}
                </p>
                {(() => {
                  const memorySummary = describeMemoryBadges(
                    finding.memory.badges,
                    finding.memory.occurrenceCount,
                  );
                  return memorySummary ? (
                    <p className="text-muted-foreground/80 text-xs leading-relaxed">
                      {memorySummary}
                    </p>
                  ) : null;
                })()}
              </div>

              <div className="flex items-center gap-4">
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                    Confidence
                  </span>
                  <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
                    {finding.confidence}/100
                  </span>
                </div>
                <div className="bg-border/40 h-8 w-px" aria-hidden="true" />
                <div className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                    Supporting signals
                  </span>
                  <span className="font-heading text-foreground text-lg font-semibold tabular-nums">
                    {finding.signalCount}
                  </span>
                </div>
              </div>

              {finding.conflict && (
                <div className="flex flex-col gap-3">
                  <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
                    Both real sides — Wavjor doesn&apos;t resolve this
                  </p>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    {(["sideA", "sideB"] as const).map((sideKey, index) => {
                      const side = finding.conflict![sideKey];
                      return (
                        <div
                          key={sideKey}
                          className="border-border/40 flex flex-1 flex-col gap-1 rounded-lg border p-3"
                        >
                          <span className="text-muted-foreground text-[10px] font-semibold tracking-[0.14em] uppercase">
                            Side {index === 0 ? "A" : "B"}
                          </span>
                          <span className="text-foreground text-sm font-semibold">
                            {side.headline}
                          </span>
                          <span className="text-muted-foreground text-xs leading-relaxed">
                            {side.description}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
                  Why Wavjor surfaced this
                </p>
                <p className="text-foreground/90 text-sm leading-relaxed">{finding.whySurfaced}</p>
                <ul className="mt-1 flex flex-col gap-2">
                  {finding.reasons.map((reason) => (
                    <li
                      key={reason}
                      className="text-muted-foreground flex items-start gap-2 text-sm"
                    >
                      <span
                        className={cn(
                          "mt-1.5 size-1 shrink-0 rounded-full",
                          KIND_COLOR[finding.kind],
                        )}
                        aria-hidden="true"
                      />
                      {reason}
                    </li>
                  ))}
                </ul>
              </div>

              <ResearchPanel
                findingId={finding.id}
                eligible={finding.researchEligible}
                open={open}
              />

              <ReasoningPanel
                findingId={finding.id}
                findingHeadline={finding.description}
                eligible={finding.reasoning.available}
                open={open}
              />

              <div className="flex flex-col gap-2">
                <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
                  Ask Wavjor to explain
                </p>
                {!hasRequestedAi ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleExplainWithAi}
                    className="w-fit gap-1.5"
                  >
                    <Sparkles className="size-3.5" aria-hidden="true" />
                    Explain with AI
                  </Button>
                ) : isExplaining ? (
                  <div className="flex items-center gap-2 py-1">
                    <Loader2
                      className="text-muted-foreground size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    <p className="text-muted-foreground text-xs">Generating explanation...</p>
                  </div>
                ) : aiError ? (
                  <p className="text-loss text-xs">{aiError}</p>
                ) : aiExplanation ? (
                  <div className="flex flex-col gap-1.5">
                    <p className="text-foreground/90 text-sm leading-relaxed">{aiExplanation}</p>
                    {aiProvider && (
                      <p className="text-muted-foreground/70 text-[10px]">
                        {getAiDisclaimer(aiProvider)}
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              {finding.weightPercent !== null && (
                <div className="flex flex-col gap-1">
                  <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
                    Your exposure
                  </p>
                  <p className="font-heading text-2xl font-semibold tabular-nums">
                    {finding.weightPercent.toFixed(1)}%
                  </p>
                </div>
              )}

              {finding.href && (
                <Link
                  href={finding.href}
                  className="text-intelligence inline-flex items-center gap-1.5 text-sm font-semibold"
                >
                  View full analysis
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
