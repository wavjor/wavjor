"use client";

import { AlertTriangle, HeartPulse, Info, TrendingUp, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { mockPortfolioInsights, type PortfolioInsightSeverity } from "@/lib/mock-portfolio-data";
import { computePortfolioMetrics, type PortfolioHealthLevel } from "@/lib/portfolio-metrics";
import { usePortfolioStore } from "@/stores/portfolio-store";

const SEVERITY_TONE: Record<PortfolioInsightSeverity, { icon: LucideIcon; className: string }> = {
  risk: { icon: AlertTriangle, className: "bg-loss/10 text-loss" },
  opportunity: { icon: TrendingUp, className: "bg-gain/10 text-gain" },
  info: { icon: Info, className: "bg-primary/10 text-primary" },
};

const HEALTH_LEVEL_DESCRIPTION: Record<PortfolioHealthLevel, string> = {
  Excellent: "Well diversified across asset classes with low concentration risk.",
  Good: "Solid diversification with some concentration in your top holdings.",
  Fair: "Moderate concentration risk — consider broadening your allocation.",
  "Needs attention": "High concentration risk — a few positions dominate your portfolio.",
};

/**
 * The health-score line is fully live (recomputed from the store). The
 * three insight cards below stay on curated mock text — generating those
 * from live holdings would be a much fuzzier task than this pass asked for.
 */
export function PortfolioInsightsPanel() {
  const holdings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const { healthScore, healthLevel } = computePortfolioMetrics(holdings, cashBalance);

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HeartPulse className="text-gain size-4 shrink-0" aria-hidden="true" />
          AI portfolio optimizer
        </CardTitle>
        <CardDescription>
          Health score {healthScore}/100 ({healthLevel}) — {HEALTH_LEVEL_DESCRIPTION[healthLevel]}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="divide-border/30 divide-y">
          {mockPortfolioInsights.map((insight) => {
            const tone = SEVERITY_TONE[insight.severity];
            const Icon = tone.icon;
            return (
              <div key={insight.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full",
                    tone.className,
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="flex flex-col gap-0.5">
                  <p className="text-sm font-semibold">{insight.title}</p>
                  <p className="text-muted-foreground text-xs leading-relaxed">{insight.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
