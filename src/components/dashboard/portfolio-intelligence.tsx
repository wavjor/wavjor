"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  HeartPulse,
  Minus,
  Radar,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { VariantProps } from "class-variance-authority";
import { Badge, badgeVariants } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Sparkline } from "@/components/dashboard/sparkline";
import { UpgradeCtaCard } from "@/components/dashboard/upgrade-cta-card";
import { cn } from "@/lib/utils";
import {
  mockMarketOverview,
  mockPortfolioIntelligence,
  type MarketSentiment,
  type RiskLevel,
} from "@/lib/mock-dashboard-data";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";

const RISK_RATING_LABEL: Record<RiskLevel, string> = {
  low: "low",
  moderate: "moderate",
  elevated: "elevated",
};

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Low Risk",
  moderate: "Medium Risk",
  elevated: "Elevated Risk",
};

const RISK_VARIANT: Record<RiskLevel, BadgeVariant> = {
  low: "profit",
  moderate: "outline",
  elevated: "loss",
};

const OUTLOOK_TONE: Record<MarketSentiment, { icon: LucideIcon; className: string }> = {
  bullish: { icon: TrendingUp, className: "text-gain" },
  neutral: { icon: Minus, className: "text-muted-foreground" },
  bearish: { icon: TrendingDown, className: "text-loss" },
};

const TREND_TONE: Record<
  "weakening" | "strengthening" | "stable",
  { icon: LucideIcon; className: string; label: string }
> = {
  weakening: { icon: TrendingDown, className: "text-loss", label: "Weakening" },
  strengthening: { icon: TrendingUp, className: "text-gain", label: "Strengthening" },
  stable: { icon: Minus, className: "text-muted-foreground", label: "Stable" },
};

function useCountUp(target: number, durationMs = 1200) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    function tick(now: number) {
      const progress = Math.min((now - start) / durationMs, 1);
      const eased = 1 - (1 - progress) ** 3;
      setValue(Math.round(target * eased));
      if (progress < 1) raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);
  return value;
}

/** Fires once after mount — the shared trigger for every "draw in" animation below (rings, meters, the risk scale marker). */
function useDrawIn() {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return drawn;
}

/** A once-only drawn confidence ring — local to this section so the Hero's own ring stays untouched. */
function IntelligenceRing({
  value,
  size = 64,
  tone = "gold",
  glow = false,
}: {
  value: number;
  size?: number;
  tone?: "gold" | "gain";
  glow?: boolean;
}) {
  const gradientId = useId();
  const drawn = useDrawIn();
  const strokeWidth = size >= 56 ? 5 : 4;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (drawn ? value : 0) / 100);
  const center = size / 2;
  const textClass =
    tone === "gain"
      ? "text-gain"
      : "text-[color-mix(in_oklch,var(--gold)_85%,var(--muted-foreground)_15%)]";

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      {glow && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-0 rounded-full blur-xl",
            tone === "gain" ? "bg-gain/25" : "bg-gold/20",
          )}
        />
      )}
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className={cn(
          "relative -rotate-90",
          tone === "gold" &&
            "drop-shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_35%,transparent)]",
        )}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        {tone === "gold" && (
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="color-mix(in oklch, var(--gold) 55%, white)" />
              <stop offset="50%" stopColor="var(--gold)" />
              <stop offset="100%" stopColor="color-mix(in oklch, var(--gold) 88%, black)" />
            </linearGradient>
          </defs>
        )}
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          className="stroke-border/40 fill-none"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          stroke={tone === "gold" ? `url(#${gradientId})` : undefined}
          className={cn(
            "fill-none transition-[stroke-dashoffset] duration-1000 ease-out",
            tone === "gain" && "stroke-gain",
          )}
          style={{ strokeDasharray: circumference, strokeDashoffset: offset }}
        />
      </svg>
      <span
        className={cn(
          "absolute font-semibold tabular-nums",
          textClass,
          tone === "gold" &&
            "drop-shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_35%,transparent)]",
          size >= 56 ? "text-base" : "text-[11px]",
        )}
      >
        {value}%
      </span>
    </div>
  );
}

/** A horizontal, once-only animated confidence meter — visual alternative to the ring so the four blocks don't read as four copies of the same widget. */
function ConfidenceMeter({ value, label = "Confidence" }: { value: number; label?: string }) {
  const drawn = useDrawIn();
  return (
    <div className="w-full max-w-40">
      <div className="flex items-baseline justify-between">
        <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
          {label}
        </span>
        <span className="text-xs font-semibold text-[color-mix(in_oklch,var(--gold)_85%,var(--muted-foreground)_15%)] tabular-nums drop-shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_35%,transparent)]">
          {value}%
        </span>
      </div>
      <div className="bg-border/40 mt-1.5 h-1.5 w-full overflow-hidden rounded-full">
        <div
          className="via-gold h-full rounded-full bg-linear-to-r from-[color-mix(in_oklch,var(--gold)_55%,white)] to-[color-mix(in_oklch,var(--gold)_88%,black)] shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_35%,transparent)] transition-[width] duration-1000 ease-out"
          style={{ width: drawn ? `${value}%` : "0%" }}
        />
      </div>
    </div>
  );
}

/** A gain→gold→loss gradient scale with a marker at the risk score — replaces a plain "Risk: 58" number with a designed component. */
function RiskScale({ score }: { score: number }) {
  const drawn = useDrawIn();
  return (
    <div className="from-gain/70 via-gold/70 to-loss/70 relative h-1.5 w-full max-w-40 rounded-full bg-linear-to-r">
      <span
        aria-hidden="true"
        className="border-background bg-foreground absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 shadow-sm transition-[left] duration-1000 ease-out"
        style={{ left: `${drawn ? score : 0}%`, marginLeft: "-6px" }}
      />
    </div>
  );
}

function UpsideChip({ value }: { value: number }) {
  return (
    <span className="bg-gain/10 text-gain inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold">
      <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />+{value}%
    </span>
  );
}

function OutlookIndicator({ trend, label }: { trend: MarketSentiment; label: string }) {
  const { icon: Icon, className } = OUTLOOK_TONE[trend];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

function TrendIndicator({ trend }: { trend: "weakening" | "strengthening" | "stable" }) {
  const { icon: Icon, className, label } = TREND_TONE[trend];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-semibold", className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {label}
    </span>
  );
}

function MonitoringStatus({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1.5 text-[11px] font-medium">
      <span className="relative flex size-1.5">
        <span
          className="bg-gold/50 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
          aria-hidden="true"
        />
        <span className="bg-gold relative inline-flex size-1.5 rounded-full" />
      </span>
      {label}
    </span>
  );
}

function BlockLabel({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {children}
    </div>
  );
}

function LastScanned({ value }: { value: string }) {
  return <p className="text-muted-foreground/70 mt-auto pt-4 text-[10px]">Last scanned {value}</p>;
}

const DETAIL_CLASS =
  "flex h-full flex-col items-center gap-3 text-center lg:items-start lg:text-left";

/**
 * The Portfolio section, reimagined as one continuous AI briefing surface
 * rather than a grid of KPI widgets: no divider lines, no per-block borders
 * or hover boxes — hierarchy and generous spacing do the separating instead.
 * Portfolio Health leads as the surface's headline (largest ring, boldest
 * type), with Recommendation / Top Opportunity / Primary Risk following as a
 * supporting row underneath, so the eye reads top-to-bottom then
 * left-to-right instead of jumping between four boxes. Every meaningful
 * value still gets its own designed component (ring, meter, chip, scale)
 * instead of appearing as plain text — same data as before, new layout.
 * Client-only because every one of those components draws in once on mount
 * — everything else below the Hero (News/Watchlist/Market Overview/
 * Settings) is untouched.
 */
export function PortfolioIntelligence() {
  const { recommendation, topOpportunity, primaryRisk } = mockPortfolioIntelligence;
  const { metrics } = useLivePortfolio();
  const healthScore = useCountUp(metrics.healthScore);
  const healthExplanation = `Diversification is ${metrics.diversificationIndex}/100, with ${RISK_RATING_LABEL[metrics.riskRating]} concentration risk across your holdings.`;
  const upside = useCountUp(topOpportunity.expectedUpside);
  const opportunitySparkline = mockMarketOverview.find(
    (instrument) => instrument.symbol === topOpportunity.symbol,
  )?.sparkline;

  return (
    <Card className="bg-card/70 gap-0 py-0 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader className="gap-1.5 pt-6 pb-0">
        <CardTitle className="flex items-center gap-2 text-xl font-semibold">
          <Sparkles className="text-gold size-4 shrink-0" aria-hidden="true" />
          Portfolio Intelligence
        </CardTitle>
        <CardDescription>
          The AI has already evaluated your portfolio — here&apos;s what deserves your attention.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-10 px-6 pt-8 pb-8 sm:px-8">
        {/* Primary: Portfolio Health leads the surface as its headline reading. */}
        <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:items-center sm:gap-7 sm:text-left">
          <IntelligenceRing value={healthScore} size={88} tone="gain" glow />
          <div className="flex flex-col items-center gap-1.5 sm:items-start">
            <BlockLabel icon={HeartPulse}>Portfolio Health</BlockLabel>
            <p className="text-xl font-bold">{metrics.healthLevel}</p>
            <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
              {healthExplanation}
            </p>
            <p className="text-muted-foreground/70 text-[10px]">Live — updated just now</p>
          </div>
        </div>

        {/* Secondary: supporting reads left-to-right, spacing only — no dividers, no boxes. */}
        <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-3">
          <div className={DETAIL_CLASS}>
            <BlockLabel icon={Target}>AI Recommendation</BlockLabel>
            <Badge variant="signal">{recommendation.action}</Badge>
            <OutlookIndicator trend={recommendation.outlookTrend} label={recommendation.outlook} />
            <p className="text-muted-foreground max-w-64 text-xs leading-relaxed">
              {recommendation.explanation}
            </p>
            <ConfidenceMeter value={recommendation.confidence} />
            <LastScanned value={recommendation.lastScan} />
          </div>

          <div className={DETAIL_CLASS}>
            <BlockLabel icon={Radar}>Top Opportunity</BlockLabel>
            <p className="font-heading text-base font-bold">{topOpportunity.name}</p>
            <div className="flex items-center gap-3">
              <IntelligenceRing value={topOpportunity.confidence} size={48} tone="gold" />
              <div className="flex flex-col items-start gap-1">
                <UpsideChip value={upside} />
                <span className="text-muted-foreground text-[10px]">Expected return</span>
              </div>
            </div>
            {opportunitySparkline && (
              <Sparkline
                data={opportunitySparkline}
                strokeClassName="text-gain"
                className="h-8 w-full max-w-40"
              />
            )}
            <p className="text-muted-foreground max-w-64 text-xs leading-relaxed">
              {topOpportunity.explanation}
            </p>
            <LastScanned value={topOpportunity.lastScan} />
          </div>

          <div className={DETAIL_CLASS}>
            <BlockLabel icon={AlertTriangle}>Primary Risk</BlockLabel>
            <p className="font-heading text-base font-bold">{primaryRisk.sector} Sector</p>
            <div className="flex items-center gap-2">
              <Badge variant={RISK_VARIANT[primaryRisk.riskLevel]}>
                {RISK_LABEL[primaryRisk.riskLevel]}
              </Badge>
              <TrendIndicator trend={primaryRisk.trend} />
            </div>
            <RiskScale score={primaryRisk.riskScore} />
            <p className="text-muted-foreground max-w-64 text-xs leading-relaxed">
              {primaryRisk.explanation}
            </p>
            <div className="mt-auto pt-4">
              <MonitoringStatus label={primaryRisk.monitoringStatus} />
            </div>
          </div>
        </div>
      </CardContent>

      <CardFooter className="border-border/30 justify-center bg-transparent py-5">
        <UpgradeCtaCard />
      </CardFooter>
    </Card>
  );
}
