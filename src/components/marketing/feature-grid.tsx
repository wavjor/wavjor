import { Bell, BrainCircuit, Flame, Layers, TrendingUp, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NotificationBadge } from "@/components/ui/notification-badge";
import { RevealOnScroll } from "@/components/marketing/reveal-on-scroll";

const GAUGE_SIZE = 56;
const STROKE_WIDTH = 5;
const RADIUS = (GAUGE_SIZE - STROKE_WIDTH * 2) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAUGE_VALUE = 87;
const GAUGE_OFFSET = CIRCUMFERENCE * (1 - GAUGE_VALUE / 100);
const CENTER = GAUGE_SIZE / 2;

const CARD_CLASS =
  "border-border/50 bg-card/70 shadow-md border backdrop-blur-xl transition-all duration-300 hover:border-gold/30 hover:shadow-lg";

function AIEngineVisual() {
  return (
    <div className="flex items-center gap-4">
      <div
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: GAUGE_SIZE, height: GAUGE_SIZE }}
      >
        <span
          aria-hidden="true"
          className="bg-gold/20 animate-glow-pulse absolute inset-0 rounded-full blur-xl"
        />
        <svg
          viewBox={`0 0 ${GAUGE_SIZE} ${GAUGE_SIZE}`}
          className="relative -rotate-90"
          style={{ width: GAUGE_SIZE, height: GAUGE_SIZE }}
          aria-hidden="true"
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            strokeWidth={STROKE_WIDTH}
            className="stroke-border/30 fill-none"
          />
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            strokeWidth={STROKE_WIDTH}
            strokeLinecap="round"
            className="stroke-gold fill-none"
            style={{ strokeDasharray: CIRCUMFERENCE, strokeDashoffset: GAUGE_OFFSET }}
          />
        </svg>
        <span className="text-gold text-glow-gold absolute text-sm font-bold tabular-nums">
          {GAUGE_VALUE}
        </span>
      </div>
      <span className="bg-gain/10 text-gain inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold">
        <TrendingUp className="size-3.5 shrink-0" aria-hidden="true" />
        +3.4% Yield Optimization
      </span>
    </div>
  );
}

function MultiAssetVisual() {
  const badges = ["BIST", "NASDAQ", "BTC", "ETH"];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {badges.map((label) => (
        <span
          key={label}
          className="border-border/50 bg-background/40 text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
        >
          <span className="relative flex size-1.5 shrink-0">
            <span
              className="bg-gain/60 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
              aria-hidden="true"
            />
            <span className="bg-gain relative inline-flex size-1.5 rounded-full" />
          </span>
          {label}
        </span>
      ))}
    </div>
  );
}

function StressTestVisual() {
  return (
    <div className="flex flex-col gap-2">
      <div className="from-gain/70 via-gold/70 to-loss/70 relative h-1.5 w-full rounded-full bg-linear-to-r">
        <span
          aria-hidden="true"
          className="bg-foreground/40 animate-glow-pulse absolute top-1/2 size-6 -translate-y-1/2 rounded-full blur-sm"
          style={{ left: "72%", marginLeft: "-12px" }}
        />
        <span
          aria-hidden="true"
          className="border-background bg-foreground absolute top-1/2 size-3 -translate-y-1/2 rounded-full border-2 shadow-sm"
          style={{ left: "72%", marginLeft: "-6px" }}
        />
      </div>
      <span className="text-muted-foreground text-xs font-medium">
        Scenario: <span className="text-loss font-semibold">-15%</span>
      </span>
    </div>
  );
}

function SmartAlertsVisual() {
  return (
    <div className="border-gold/20 from-gold/[0.08] via-card to-card flex items-center gap-3 rounded-xl border bg-linear-to-br p-3">
      <span className="relative flex size-8 shrink-0 items-center justify-center">
        <span
          aria-hidden="true"
          className="bg-gold/25 animate-glow-pulse absolute inset-0 rounded-full blur-md"
        />
        <span className="bg-gold/15 text-gold shadow-glow relative flex size-8 items-center justify-center rounded-full">
          <Bell className="size-4" aria-hidden="true" />
        </span>
        <NotificationBadge dot className="bg-gold ring-card" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold">Wavjor Alert</p>
        <p className="text-muted-foreground truncate text-[11px]">BTC crossed $100,000</p>
      </div>
    </div>
  );
}

const FEATURES: Array<{
  icon: LucideIcon;
  title: string;
  description: string;
  Visual: () => React.JSX.Element;
}> = [
  {
    icon: BrainCircuit,
    title: "AI Portfolio Engine",
    description:
      "Deep HHI concentration scoring and tactical rebalancing signals, continuously reading your portfolio.",
    Visual: AIEngineVisual,
  },
  {
    icon: Layers,
    title: "Multi-Asset Sync",
    description:
      "US equities, BIST, crypto, and commodities — tracked side by side under one roof.",
    Visual: MultiAssetVisual,
  },
  {
    icon: Flame,
    title: "Interactive Stress Testing",
    description:
      'Run real-time "what-if" scenarios and see the exact dollar impact before it happens.',
    Visual: StressTestVisual,
  },
  {
    icon: Bell,
    title: "Smart AI Alerts",
    description:
      "AI-generated and custom rules, watching your portfolio and the market around the clock.",
    Visual: SmartAlertsVisual,
  },
];

/** Rich, visual feature cards — each pairs the usual icon+copy with a small bespoke illustration instead of plain text alone. */
export function FeatureGrid() {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {FEATURES.map((feature, index) => (
        <RevealOnScroll key={feature.title} delay={index * 100}>
          <Card className={CARD_CLASS}>
            <CardHeader>
              <span className="bg-primary/10 text-primary mb-2 flex size-9 items-center justify-center rounded-lg">
                <feature.icon className="size-4.5" aria-hidden="true" />
              </span>
              <CardTitle>{feature.title}</CardTitle>
              <CardDescription>{feature.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <feature.Visual />
            </CardContent>
          </Card>
        </RevealOnScroll>
      ))}
    </div>
  );
}
