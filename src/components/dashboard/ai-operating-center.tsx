"use client";

import { useEffect, useId, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  Gauge,
  Newspaper,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ExpandableSearch } from "@/components/search/expandable-search";
import { cn } from "@/lib/utils";
import {
  mockAiBriefLines,
  mockAiIntelligenceFragments,
  mockAiOperatingCenter,
  type MarketSentiment,
} from "@/lib/mock-dashboard-data";

const OUTLOOK_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

type Fragment = {
  id: number;
  text: string;
  top: string;
  left: string;
  duration: number;
  delay: number;
  driftX: number;
  driftY: number;
};

function useBackgroundFragments(pool: string[], count: number) {
  const [fragments, setFragments] = useState<Fragment[] | null>(null);

  useEffect(() => {
    const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
    setFragments(
      shuffled.map((text, index) => ({
        id: index,
        text,
        top: `${5 + Math.random() * 78}%`,
        left: `${2 + Math.random() * 90}%`,
        duration: 20 + Math.random() * 20,
        delay: Math.random() * -20,
        driftX: Math.random() * 26 - 13,
        driftY: Math.random() * 26 - 13,
      })),
    );
  }, [pool, count]);

  return fragments;
}

/**
 * Scattered, low-opacity text fragments — never cards, never fully readable.
 * Populated client-side only (randomized per load) so the fade-in itself
 * doubles as the "background appears first" load sequence, instead of a
 * separate reveal animation on top of server-rendered content.
 */
function BackgroundIntelligence({ pool }: { pool: string[] }) {
  const fragments = useBackgroundFragments(pool, 9);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!fragments) return;
    const id = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(id);
  }, [fragments]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl"
    >
      {fragments?.map((fragment) => (
        <span
          key={fragment.id}
          className={cn(
            "animate-drift-slow text-foreground absolute text-xs font-medium whitespace-nowrap blur-[20px] transition-opacity ease-out",
            visible ? "opacity-[0.11] duration-[1400ms]" : "opacity-0 duration-0",
          )}
          style={
            {
              top: fragment.top,
              left: fragment.left,
              animationDuration: `${fragment.duration}s`,
              animationDelay: `${fragment.delay}s`,
              "--drift-x": `${fragment.driftX}px`,
              "--drift-y": `${fragment.driftY}px`,
            } as CSSProperties
          }
        >
          {fragment.text}
        </span>
      ))}
    </div>
  );
}

/**
 * Honest availability signal, not a fake "currently scanning" claim: Ask
 * Wavjor (the real, OpenAI-backed panel further down this page) is genuinely
 * available whenever this renders — that's the one state this widget can
 * actually vouch for, so that's all it says.
 */
function AIStatusWidget() {
  return (
    <div className="border-border/50 bg-card/50 absolute top-4 right-4 z-10 flex flex-col items-end gap-1 rounded-2xl border px-4 py-2.5 text-right backdrop-blur-md sm:top-6 sm:right-6">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
        <span className="relative flex size-2">
          <span
            className="bg-gain/50 animate-glow-pulse absolute inset-0 rounded-full blur-[3px]"
            aria-hidden="true"
          />
          <span className="bg-gain relative inline-flex size-2 rounded-full" />
        </span>
        Wavjor AI
      </span>
      <span className="text-muted-foreground text-[11px]">Ready to help</span>
    </div>
  );
}

function ConclusionPill({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
}) {
  return (
    <span className="border-gold/20 bg-gold/10 text-gold inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium">
      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
      {label}
      <span aria-hidden="true" className="text-gold/50">
        →
      </span>
      <span className="font-semibold">{value}</span>
    </span>
  );
}

/**
 * The Hero's visual anchor. Draws once on mount (stroke-dashoffset, no
 * replay) — deliberately not a `key` remount, so the drawn ring never
 * resets.
 */
function ConfidenceRing({ value }: { value: number }) {
  const gradientId = useId();
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (drawn ? value : 0) / 100);

  return (
    <div className="relative flex size-16 shrink-0 items-center justify-center">
      <span aria-hidden="true" className="bg-gold/10 absolute inset-0 rounded-full blur-xl" />
      <svg
        viewBox="0 0 64 64"
        className="relative size-16 -rotate-90 drop-shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_40%,transparent)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="color-mix(in oklch, var(--gold) 55%, white)" />
            <stop offset="50%" stopColor="var(--gold)" />
            <stop offset="100%" stopColor="color-mix(in oklch, var(--gold) 88%, black)" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r={radius} strokeWidth="5" className="stroke-border/40 fill-none" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          strokeWidth="5"
          strokeLinecap="round"
          stroke={`url(#${gradientId})`}
          className="fill-none transition-[stroke-dashoffset] duration-1000 ease-out"
          style={{ strokeDasharray: circumference, strokeDashoffset: offset }}
        />
      </svg>
      <span className="absolute text-sm font-semibold text-[color-mix(in_oklch,var(--gold)_85%,var(--muted-foreground)_15%)] tabular-nums drop-shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_45%,transparent)]">
        {value}%
      </span>
    </div>
  );
}

function CapabilityIndicator({
  icon: Icon,
  iconClassName,
  children,
}: {
  icon: LucideIcon;
  iconClassName: string;
  children: React.ReactNode;
}) {
  return (
    <span className="border-border/50 bg-card/30 text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs">
      <Icon className={cn("size-3 shrink-0", iconClassName)} aria-hidden="true" />
      {children}
    </span>
  );
}

/**
 * The dashboard Hero, reimagined as an AI Operating Center rather than a
 * search-first SaaS hero: a compact, always-alive composition anchored by
 * the real Ask Wavjor entry point. Client-only because the ambient
 * background depends on client-only randomization — page.tsx stays a server
 * component and just renders this as a leaf.
 *
 * Deliberately does NOT show live-looking telemetry (scan counts, "updated
 * N sec ago" clocks, a rotating "currently doing X" status) — none of that
 * was ever backed by a real system, and showing fabricated numbers next to
 * genuinely real data elsewhere on this dashboard risked users trusting it
 * as if it were real. See `mockAiOperatingCenter`'s remaining fields
 * (outlook/confidence/opportunities/risks) for the illustrative summary
 * pills that are still mock — those are labeled and scoped separately, not
 * touched by this pass.
 */
export function AIOperatingCenter() {
  return (
    <section
      aria-label="AI Operating Center"
      className="border-border/40 bg-card/40 relative isolate mx-auto w-full max-w-5xl overflow-visible rounded-3xl border px-4 py-10 shadow-md backdrop-blur-xl sm:px-8 lg:py-12"
    >
      <BackgroundIntelligence pool={mockAiIntelligenceFragments} />
      <AIStatusWidget />

      <div
        style={{ animationDelay: "260ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 relative z-10 flex flex-col items-center gap-4 pt-10 text-center duration-1000 sm:pt-6"
      >
        <h1 className="font-heading text-3xl font-semibold sm:text-4xl">
          Today&apos;s Intelligence
        </h1>
        <p className="text-muted-foreground max-w-md text-sm text-balance">
          We&apos;ve already analyzed today&apos;s markets and prepared your investment briefing.
        </p>

        <div className="flex w-full max-w-xl flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-center sm:gap-6">
          <div className="max-w-sm text-center sm:text-left">
            <p className="text-gold text-glow-gold text-[11px] font-semibold tracking-wide uppercase">
              AI Brief
            </p>
            <p className="text-foreground/90 mt-1.5 text-sm leading-relaxed text-balance">
              {mockAiBriefLines.join(" ")}
            </p>
          </div>
          <div className="flex flex-col items-center gap-1">
            <ConfidenceRing value={mockAiOperatingCenter.confidenceScore} />
            <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
              AI Confidence
            </span>
          </div>
        </div>

        <div className="mt-1 w-full max-w-lg opacity-85 transition-opacity duration-500 focus-within:opacity-100 hover:opacity-100">
          <ExpandableSearch
            icon={Sparkles}
            placeholder="Ask Wavjor AI about any stock, crypto, ETF or market..."
            footerHint="Press Enter to ask Wavjor AI"
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <ConclusionPill
            icon={TrendingUp}
            label="Market Outlook"
            value={OUTLOOK_LABEL[mockAiOperatingCenter.outlook]}
          />
          <ConclusionPill
            icon={Gauge}
            label="Confidence"
            value={`${mockAiOperatingCenter.confidenceScore}%`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <CapabilityIndicator icon={Check} iconClassName="text-gain">
            {mockAiOperatingCenter.opportunitiesFound} Opportunities Found
          </CapabilityIndicator>
          <CapabilityIndicator icon={AlertTriangle} iconClassName="text-loss">
            {mockAiOperatingCenter.risksDetected} Risks Detected
          </CapabilityIndicator>
          <CapabilityIndicator icon={Newspaper} iconClassName="text-accent-foreground">
            {mockAiOperatingCenter.newsSummarized} News Summarized
          </CapabilityIndicator>
          <CapabilityIndicator icon={BrainCircuit} iconClassName="text-gold">
            {mockAiOperatingCenter.reportsReady} Reports Ready
          </CapabilityIndicator>
        </div>
      </div>
    </section>
  );
}
