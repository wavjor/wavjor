import type { VariantProps } from "class-variance-authority";
import { Sparkles } from "lucide-react";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  AI_DISCLAIMER,
  mockAiInsight,
  type MarketSentiment,
  type RiskLevel,
} from "@/lib/mock-dashboard-data";

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const SENTIMENT_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

const SENTIMENT_VARIANT: Record<MarketSentiment, BadgeVariant> = {
  bullish: "profit",
  neutral: "outline",
  bearish: "loss",
};

const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Low risk",
  moderate: "Moderate risk",
  elevated: "Elevated risk",
};

const RISK_VARIANT: Record<RiskLevel, BadgeVariant> = {
  low: "profit",
  moderate: "outline",
  elevated: "loss",
};

export function AIInsightCard({ className }: { className?: string } = {}) {
  const { status, sentiment, riskLevel, confidenceScore } = mockAiInsight;

  return (
    <Card
      className={cn(
        "col-span-full bg-linear-to-br from-gold/[0.05] via-card/70 to-card/70 shadow-md backdrop-blur-xl transition-shadow duration-500 hover:shadow-glow",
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
            <CardTitle>AI market insight</CardTitle>
          </div>
          <Badge variant="outline" className="text-muted-foreground shrink-0">
            {mockAiInsight.generatedAt}
          </Badge>
        </div>
        <CardDescription>{AI_DISCLAIMER}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="ai" className="capitalize">
            {status}
          </Badge>
          <Badge variant={SENTIMENT_VARIANT[sentiment]}>{SENTIMENT_LABEL[sentiment]}</Badge>
          <Badge variant={RISK_VARIANT[riskLevel]}>{RISK_LABEL[riskLevel]}</Badge>
          <Badge variant="ai">{confidenceScore}% confidence</Badge>
        </div>
        <p className="text-foreground/90 text-sm leading-relaxed">{mockAiInsight.summary}</p>
        <ul className="flex flex-col gap-2">
          {mockAiInsight.highlights.map((highlight) => (
            <li key={highlight} className="text-muted-foreground flex items-start gap-2 text-sm">
              <span className="bg-gold mt-1.5 size-1 shrink-0 rounded-full" />
              {highlight}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
