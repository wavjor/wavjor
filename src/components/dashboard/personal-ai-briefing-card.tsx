"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getPersonalAiBriefingAction } from "@/features/personal-intelligence/actions";
import { getAiDisclaimer, type AiExplanation } from "@/features/ai-analysis/types";

/**
 * Personal Intelligence V2 Phase 3 — "Why does this matter to me?" A
 * distinct card from `PersonalSummaryCard` ("What matters to me today?"):
 * that one renders deterministic facts/priorities, this one renders the AI
 * explanation of those same facts (`getPersonalAiBriefingAction()` →
 * `buildPersonalIntelligenceContext()` → `AiProvider.explainPersonalIntelligence()`
 * → `AiExplanation`). Reuses `AIInsightCard`'s gold-glow gradient treatment
 * (the established "AI-touched surface" visual language) rather than
 * inventing a new one. Never shows `explanation.provider`/`.model` — those
 * stay admin-only, same discipline as every other AI card in this app.
 *
 * Phase 6: `getPersonalAiBriefingAction()` derives portfolio/watchlist data
 * from the database itself now, so this component no longer reads/passes
 * client-side state — it just triggers the action once on mount.
 */
export function PersonalAiBriefingCard() {
  const [explanation, setExplanation] = useState<AiExplanation | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getPersonalAiBriefingAction().then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setHasError(true);
      } else {
        setExplanation(result.explanation);
        setHasError(false);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <div className="flex items-center gap-2">
            <span className="relative flex size-7 items-center justify-center">
              <span
                className="bg-gold/40 animate-glow-pulse absolute inset-0 rounded-full blur-sm"
                aria-hidden="true"
              />
              <span className="bg-gold/15 text-gold relative flex size-7 items-center justify-center rounded-full">
                <Sparkles className="size-4" />
              </span>
            </span>
            <CardTitle>Wavjor Briefing</CardTitle>
          </div>
          <CardDescription>Why does this matter to me?</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </CardContent>
      </Card>
    );
  }

  if (hasError || !explanation) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
            Wavjor Briefing
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Sparkles}
            title="Briefing unavailable"
            description="Your personal AI briefing couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        "from-gold/[0.05] via-card/70 to-card/70 hover:shadow-glow bg-linear-to-br shadow-md backdrop-blur-xl transition-shadow duration-500",
      )}
    >
      <CardHeader>
        <div className="flex items-center gap-2">
          <span className="relative flex size-7 items-center justify-center">
            <span
              className="bg-gold/40 animate-glow-pulse absolute inset-0 rounded-full blur-sm"
              aria-hidden="true"
            />
            <span className="bg-gold/15 text-gold relative flex size-7 items-center justify-center rounded-full">
              <Sparkles className="size-4" />
            </span>
          </span>
          <CardTitle>Wavjor Briefing</CardTitle>
        </div>
        <CardDescription>Why does this matter to me?</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-foreground/90 text-sm leading-relaxed">{explanation.explanation}</p>
      </CardContent>
      <CardFooter className="border-border/30 flex-col items-start gap-1 bg-transparent">
        <p className="text-muted-foreground text-xs">
          Based on your portfolio, watchlist and relevant market activity.
        </p>
        <p className="text-muted-foreground/70 text-[10px]">
          {getAiDisclaimer(explanation.provider)}
        </p>
      </CardFooter>
    </Card>
  );
}
