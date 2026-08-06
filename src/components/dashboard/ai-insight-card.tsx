"use client";

import { useEffect, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { Sparkles, SparklesIcon } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { analyzePortfolioAction } from "@/features/ai-analysis/actions";
import {
  getAiDisclaimer,
  type AiAnalysisResult,
  type AiSentiment,
} from "@/features/ai-analysis/types";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SENTIMENT_LABEL: Record<AiSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

const SENTIMENT_VARIANT: Record<AiSentiment, BadgeVariant> = {
  bullish: "profit",
  neutral: "outline",
  bearish: "loss",
};

/**
 * Real portfolio analysis, not the old static `mockAiInsight` — goes
 * through the same `AiProvider` abstraction (`features/ai-analysis/`) as
 * Asset Detail and the Portfolio page's AI Optimizer panel via
 * `analyzePortfolioAction()`. Phase 6: that action derives holdings from the
 * database itself now (`getServerPersonalSummaryInput()`), so this
 * component no longer reads/passes client-side portfolio state — it just
 * triggers the action once on mount. The deterministic provider resolves
 * near-instantly, so the loading skeleton is brief by design, not a fake
 * "Generating AI..." animation; a real OpenAI provider may take longer, and
 * `service.ts`'s own cache keeps a re-render from re-triggering a fresh call.
 */
export function AIInsightCard({ className }: { className?: string } = {}) {
  const [analysis, setAnalysis] = useState<AiAnalysisResult | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    analyzePortfolioAction().then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setHasError(true);
      } else {
        setAnalysis(result.analysis);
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
      <Card className={cn("bg-card/70 shadow-md backdrop-blur-xl", className)}>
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
            <CardTitle>Wavjor Portfolio Intelligence</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </CardContent>
      </Card>
    );
  }

  if (hasError || !analysis) {
    return (
      <Card className={cn("bg-card/70 shadow-md backdrop-blur-xl", className)}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
            Wavjor Portfolio Intelligence
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={SparklesIcon}
            title="Analysis unavailable"
            description="Portfolio analysis couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        "from-gold/[0.05] via-card/70 to-card/70 hover:shadow-glow bg-linear-to-br shadow-md backdrop-blur-xl transition-shadow duration-500",
        className,
      )}
    >
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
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
            <CardTitle>Wavjor Portfolio Intelligence</CardTitle>
          </div>
          <Badge variant="outline" className="text-muted-foreground shrink-0">
            {analysis.score}/100
          </Badge>
        </div>
        <CardDescription>{getAiDisclaimer(analysis.provider)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="ai" className="capitalize">
            {analysis.provider}
          </Badge>
          <Badge variant={SENTIMENT_VARIANT[analysis.sentiment]}>
            {SENTIMENT_LABEL[analysis.sentiment]}
          </Badge>
          <Badge variant="outline">{analysis.momentum}</Badge>
          <Badge variant="ai">{analysis.confidence}% confidence</Badge>
        </div>
        <p className="text-foreground/90 text-sm leading-relaxed">{analysis.summary}</p>
        <ul className="flex flex-col gap-2">
          {analysis.keyFactors.map((factor) => (
            <li key={factor} className="text-muted-foreground flex items-start gap-2 text-sm">
              <span className="bg-gold mt-1.5 size-1 shrink-0 rounded-full" />
              {factor}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
