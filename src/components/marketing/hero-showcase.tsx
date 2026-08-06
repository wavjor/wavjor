import { Bell, Flame, RefreshCw, Shield, Sparkles, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const GAUGE_SIZE = 108;
const STROKE_WIDTH = 9;
const RADIUS = (GAUGE_SIZE - STROKE_WIDTH * 2) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAUGE_VALUE = 87;
const GAUGE_OFFSET = CIRCUMFERENCE * (1 - GAUGE_VALUE / 100);
const CENTER = GAUGE_SIZE / 2;

const TACTICAL_SIGNALS = [
  {
    label: "Trim technology concentration",
    confidence: 89,
    icon: RefreshCw,
    tone: "bg-primary/10 text-primary",
  },
  {
    label: "Hedge crypto downside exposure",
    confidence: 76,
    icon: Shield,
    tone: "bg-loss/10 text-loss",
  },
];

function PanelHeader({
  icon: Icon,
  label,
  live,
}: {
  icon: LucideIcon;
  label: string;
  live?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        {label}
      </span>
      {live && (
        <span className="text-gain inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-wide uppercase">
          <span className="relative flex size-1.5">
            <span
              className="bg-gain/60 animate-glow-pulse absolute inset-0 rounded-full blur-[2px]"
              aria-hidden="true"
            />
            <span className="bg-gain relative inline-flex size-1.5 rounded-full" />
          </span>
          Live
        </span>
      )}
    </div>
  );
}

/**
 * A full-width bento grid — no tabs, no auto-play, every module visible at
 * once. Purely illustrative/static (no client state needed at all now,
 * unlike the previous carousel version), which keeps the marketing page as
 * light as possible. "Live"/glow cues are plain CSS (`animate-glow-pulse`),
 * not JS-driven interactivity.
 */
export function HeroShowcase() {
  return (
    <div className="relative mx-auto w-full">
      <div
        aria-hidden="true"
        className="bg-gold/20 pointer-events-none absolute -top-12 -right-12 size-64 rounded-full blur-3xl"
      />
      <div
        aria-hidden="true"
        className="bg-primary/10 pointer-events-none absolute -bottom-12 -left-12 size-64 rounded-full blur-3xl"
      />

      <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden lg:block">
        <div className="border-border/50 bg-card/70 animate-float absolute -top-6 -left-6 flex -rotate-6 items-center gap-2 rounded-xl border px-3 py-2 shadow-lg backdrop-blur-sm">
          <span className="flex flex-col leading-tight">
            <span className="text-[10px] font-semibold">HHI Index: 0.18</span>
            <span className="text-gain text-[9px] font-medium">Optimal</span>
          </span>
        </div>
        <div className="border-border/50 bg-card/70 animate-float absolute -top-6 right-[28%] flex rotate-3 items-center gap-2 rounded-xl border px-3 py-2 shadow-lg backdrop-blur-sm [animation-delay:1.4s]">
          <span className="flex flex-col leading-tight">
            <span className="text-[10px] font-semibold">NVDA Rebalance Signal</span>
            <span className="text-gold text-glow-gold text-[9px] font-medium">
              89% AI Confidence
            </span>
          </span>
        </div>
      </div>

      <div className="relative grid grid-cols-1 gap-4 lg:grid-cols-3 lg:grid-rows-2">
        {/* Main span — AI Portfolio Engine */}
        <div className="border-border/60 bg-card/70 relative overflow-hidden rounded-2xl border p-6 shadow-2xl shadow-black/30 backdrop-blur-xl lg:col-span-2 lg:row-span-2">
          <PanelHeader icon={Sparkles} label="AI Portfolio Engine" live />

          <div className="mt-6 flex flex-col gap-8 sm:flex-row sm:items-center">
            <div
              className="relative flex shrink-0 items-center justify-center"
              style={{ width: GAUGE_SIZE, height: GAUGE_SIZE }}
            >
              <span
                aria-hidden="true"
                className="bg-gold/20 absolute -inset-8 rounded-full blur-3xl"
              />
              <svg
                viewBox={`0 0 ${GAUGE_SIZE} ${GAUGE_SIZE}`}
                className="relative -rotate-90 drop-shadow-[0_0_20px_color-mix(in_oklch,var(--gold)_60%,transparent)]"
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
                  className="fill-none stroke-[color-mix(in_oklch,var(--gold)_90%,var(--muted-foreground)_10%)]"
                  style={{ strokeDasharray: CIRCUMFERENCE, strokeDashoffset: GAUGE_OFFSET }}
                />
              </svg>
              <div className="absolute flex flex-col items-center">
                <span className="text-3xl font-bold text-[color-mix(in_oklch,var(--gold)_90%,var(--muted-foreground)_10%)] tabular-nums drop-shadow-[0_0_20px_color-mix(in_oklch,var(--gold)_60%,transparent)]">
                  {GAUGE_VALUE}
                </span>
                <span className="text-muted-foreground text-[9px] font-medium tracking-wide uppercase">
                  Health score
                </span>
              </div>
            </div>

            <div className="flex flex-1 flex-col gap-3">
              {TACTICAL_SIGNALS.map((signal) => (
                <div
                  key={signal.label}
                  className="border-border/40 bg-background/30 flex items-center gap-3 rounded-xl border p-3.5"
                >
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-full",
                      signal.tone,
                    )}
                  >
                    <signal.icon className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{signal.label}</p>
                    <p className="text-gold text-glow-gold text-xs font-semibold tabular-nums">
                      {signal.confidence}% AI Confidence
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Side top — Live Stress Test */}
        <div className="border-border/60 bg-card/70 relative overflow-hidden rounded-2xl border p-5 shadow-xl shadow-black/20 backdrop-blur-xl">
          <PanelHeader icon={Flame} label="Live Stress Test" />
          <div className="mt-4 flex flex-col gap-1">
            <span className="text-sm font-semibold">If BTC drops 15%</span>
            <span className="text-loss text-3xl font-bold tabular-nums">-$3,245</span>
            <span className="text-loss text-xs font-semibold tabular-nums">
              -2.6% of portfolio value
            </span>
          </div>
        </div>

        {/* Side bottom — Smart Alert Trigger, gold ambient glow */}
        <div className="border-gold/20 from-gold/[0.08] via-card to-card relative overflow-hidden rounded-2xl border bg-linear-to-br p-5 shadow-xl shadow-black/20 backdrop-blur-xl">
          <div
            aria-hidden="true"
            className="bg-gold/25 pointer-events-none absolute -right-8 -bottom-8 size-32 rounded-full blur-2xl"
          />
          <PanelHeader icon={Bell} label="Smart Alert Trigger" />
          <div className="relative mt-4 flex items-start gap-3">
            <span className="bg-gold/15 text-gold flex size-9 shrink-0 items-center justify-center rounded-full">
              <Sparkles className="size-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold">Tech concentration above 50%</p>
              <p className="text-gold text-glow-gold mt-0.5 text-xs font-semibold">
                AI alert triggered
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
