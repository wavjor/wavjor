"use client";

import { useEffect, useState } from "react";
import type { VariantProps } from "class-variance-authority";
import { AlertOctagon, Sparkles } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { computePortfolioMetrics } from "@/lib/portfolio-metrics";
import { usePortfolioStore } from "@/stores/portfolio-store";
import type { RiskLevel } from "@/lib/mock-dashboard-data";

const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Low Risk",
  moderate: "Moderate Risk",
  elevated: "Elevated Risk",
};

const RISK_VARIANT: Record<RiskLevel, VariantProps<typeof badgeVariants>["variant"]> = {
  low: "profit",
  moderate: "outline",
  elevated: "loss",
};

/** A larger, once-drawn radial gauge for the hero — same mechanics as the small rings elsewhere, sized up as this page's focal point. */
function HealthGauge({ value }: { value: number }) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const size = 112;
  const strokeWidth = 8;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (drawn ? value : 0) / 100);
  const center = size / 2;

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <span aria-hidden="true" className="bg-gold/20 absolute inset-0 rounded-full blur-2xl" />
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="relative -rotate-90"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          className="stroke-border/30 fill-none"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          className="stroke-gold fill-none transition-[stroke-dashoffset] duration-1000 ease-out"
          style={{ strokeDasharray: circumference, strokeDashoffset: offset }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-gold text-glow-gold text-3xl font-bold tabular-nums">{value}</span>
        <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
          / 100
        </span>
      </div>
    </div>
  );
}

/**
 * The page's executive-summary banner. Every number is `computePortfolioMetrics`
 * — the same live math behind `/portfolio` — not a second parallel score.
 * "Gold" here means this app's actual `--gold` token (already tuned for a
 * rich, non-flat amber), not a raw `amber-400` literal that would clash with
 * the rest of the token system.
 */
export function AIHealthHero() {
  const holdings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const simulation = usePortfolioStore((state) => state.simulation);
  const displayedHoldings = simulation?.simulatedHoldings ?? holdings;
  const metrics = computePortfolioMetrics(displayedHoldings, cashBalance);

  const topSlice = metrics.allocation[0];
  const isConcentrated = Boolean(topSlice && topSlice.percent > 40);
  const concentrationMessage =
    isConcentrated && topSlice
      ? `HHI Alert: Over-exposed to ${topSlice.label} (${topSlice.percent.toFixed(0)}% of portfolio)`
      : "Well diversified — no single category exceeds 40% of your portfolio.";

  return (
    <Card className="ring-gold/20 bg-card/70 relative overflow-hidden shadow-md backdrop-blur-xl">
      <div
        aria-hidden="true"
        className="bg-gold/10 pointer-events-none absolute -top-24 -right-24 size-72 rounded-full blur-3xl"
      />
      <CardContent className="relative flex flex-col items-center gap-6 py-8 text-center sm:flex-row sm:text-left">
        <HealthGauge value={metrics.healthScore} />
        <div className="flex flex-1 flex-col items-center gap-3 sm:items-start">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <span className="text-gold inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              AI Health Index
            </span>
            {simulation && (
              <span className="border-primary/30 bg-primary/10 text-primary inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                <span className="relative flex size-1.5">
                  <span
                    className="bg-primary/60 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
                    aria-hidden="true"
                  />
                  <span className="bg-primary relative inline-flex size-1.5 rounded-full" />
                </span>
                Simulated view
              </span>
            )}
          </div>
          <p className="font-heading text-2xl font-bold">{metrics.healthLevel}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <Badge variant={RISK_VARIANT[metrics.riskRating]}>
              {RISK_LABEL[metrics.riskRating]}
            </Badge>
            <Badge variant="outline">Diversification {metrics.diversificationIndex}/100</Badge>
          </div>
          <p
            className={cn(
              "flex items-center gap-1.5 text-sm",
              isConcentrated ? "text-loss" : "text-muted-foreground",
            )}
          >
            <AlertOctagon className="size-4 shrink-0" aria-hidden="true" />
            {concentrationMessage}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
