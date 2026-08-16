"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, HeartPulse, Rocket, Sparkles, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { analyzePortfolioAction } from "@/features/ai-analysis/actions";
import type { AiAnalysisResult } from "@/features/ai-analysis/types";

/**
 * "Portfolio Assessment" — Portfolio Page Redesign, Part 6: renamed from
 * "AI portfolio optimizer," a label the task's own brief called "too
 * generic and too strong" for what this actually is (a real `AiProvider`
 * summary/keyFactors/risks read, never an automated optimizer/rebalancer —
 * nothing here places a trade or claims to manage the portfolio). Copy-only
 * rename; the underlying `analyzePortfolioAction()`/`AiProvider` call is
 * unchanged. That action derives holdings from the database itself, so this
 * component never reads/passes client-side portfolio state.
 */
export function PortfolioAssessment() {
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
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-56" />
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </CardContent>
      </Card>
    );
  }

  if (hasError || !analysis) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HeartPulse className="text-gain size-4 shrink-0" aria-hidden="true" />
            Portfolio Assessment
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={Sparkles}
            title="Analysis unavailable"
            description="Portfolio analysis couldn't be generated right now."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HeartPulse className="text-gain size-4 shrink-0" aria-hidden="true" />
          Portfolio Assessment
        </CardTitle>
        <CardDescription>{analysis.summary}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="divide-border/30 divide-y">
          {analysis.keyFactors.map((factor) => (
            <div key={factor} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="bg-gain/10 text-gain flex size-8 shrink-0 items-center justify-center rounded-full">
                <TrendingUp className="size-4" aria-hidden="true" />
              </span>
              <p className="text-sm leading-relaxed">{factor}</p>
            </div>
          ))}
          {analysis.risks.map((risk) => (
            <div key={risk} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="bg-loss/10 text-loss flex size-8 shrink-0 items-center justify-center rounded-full">
                <AlertTriangle className="size-4" aria-hidden="true" />
              </span>
              <p className="text-sm leading-relaxed">{risk}</p>
            </div>
          ))}
          {analysis.catalysts.map((catalyst) => (
            <div key={catalyst} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="bg-gold/10 text-gold flex size-8 shrink-0 items-center justify-center rounded-full">
                <Rocket className="size-4" aria-hidden="true" />
              </span>
              <p className="text-sm leading-relaxed">{catalyst}</p>
            </div>
          ))}
        </div>
        {analysis.relatedAssets.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Related
            </span>
            {analysis.relatedAssets.map((symbol) => (
              <Badge key={symbol} variant="outline" className="text-[10px]">
                {symbol}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
