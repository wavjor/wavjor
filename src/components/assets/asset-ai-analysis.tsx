import type { VariantProps } from "class-variance-authority";
import { AlertTriangle, Rocket, Sparkles, SparklesIcon } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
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
 * A pure renderer — all the scoring/factor/risk logic that used to live
 * here now lives in `features/ai-analysis/providers/deterministic-provider.ts`,
 * behind the same `AiProvider` interface Dashboard/Portfolio's AI surfaces
 * also go through. `analysis` is `null` when the page's `analyzeAsset()`
 * call threw (or the caller hasn't computed it) — renders an honest
 * "Analysis unavailable" state instead of crashing this section or
 * fabricating a result.
 */
export function AssetAiAnalysis({ analysis }: { analysis: AiAnalysisResult | null }) {
  if (!analysis) {
    return (
      <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
            AI analysis
          </CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState
            icon={SparklesIcon}
            title="Analysis unavailable"
            description="AI analysis couldn't be generated for this asset right now."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="from-gold/[0.05] via-card/70 to-card/70 bg-linear-to-br shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
            AI analysis
          </CardTitle>
          <Badge variant="ai">{analysis.confidence}% confidence</Badge>
        </div>
        <CardDescription>{getAiDisclaimer(analysis.provider)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={SENTIMENT_VARIANT[analysis.sentiment]}>
            {SENTIMENT_LABEL[analysis.sentiment]}
          </Badge>
          <Badge variant="outline">{analysis.momentum}</Badge>
        </div>
        <p className="text-foreground/90 text-sm leading-relaxed">{analysis.summary}</p>
        <div>
          <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
            Key factors
          </p>
          <ul className="flex flex-col gap-1.5">
            {analysis.keyFactors.map((factor) => (
              <li key={factor} className="flex items-start gap-2 text-sm">
                <span className="bg-gold mt-1.5 size-1 shrink-0 rounded-full" aria-hidden="true" />
                {factor}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
            Risk factors
          </p>
          <ul className="flex flex-col gap-1.5">
            {analysis.risks.map((risk) => (
              <li key={risk} className="flex items-start gap-2 text-sm">
                <AlertTriangle className="text-loss mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {risk}
              </li>
            ))}
          </ul>
        </div>
        {analysis.catalysts.length > 0 && (
          <div>
            <p className="text-muted-foreground mb-2 text-xs font-semibold tracking-wide uppercase">
              Catalysts to watch
            </p>
            <ul className="flex flex-col gap-1.5">
              {analysis.catalysts.map((catalyst) => (
                <li key={catalyst} className="flex items-start gap-2 text-sm">
                  <Rocket className="text-gold mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {catalyst}
                </li>
              ))}
            </ul>
          </div>
        )}
        {analysis.relatedAssets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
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
