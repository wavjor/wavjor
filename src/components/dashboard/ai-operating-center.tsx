"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  Clock,
  Gauge,
  Newspaper,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { ExpandableSearch } from "@/components/search/expandable-search";
import { cn } from "@/lib/utils";
import {
  mockAiActivity,
  mockAiActivityTasks,
  mockAiBriefLines,
  mockAiIntelligenceFragments,
  mockAiOperatingCenter,
  mockAiStatusRotation,
  type MarketSentiment,
} from "@/lib/mock-dashboard-data";

const OUTLOOK_LABEL: Record<MarketSentiment, string> = {
  bullish: "Bullish",
  neutral: "Neutral",
  bearish: "Bearish",
};

function useRotatingIndex(length: number, intervalMs: number) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setIndex((current) => (current + 1) % length), intervalMs);
    return () => clearInterval(id);
  }, [length, intervalMs]);
  return index;
}

function useLiveAgo(startSeconds: number) {
  const [seconds, setSeconds] = useState(startSeconds);
  useEffect(() => {
    const id = setInterval(() => setSeconds((current) => current + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return seconds < 60 ? `${seconds} sec ago` : `${Math.floor(seconds / 60)} min ago`;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", handler);
    return () => query.removeEventListener("change", handler);
  }, []);
  return reduced;
}

function useCountUp(target: number, durationMs: number) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (durationMs <= 0) {
      setValue(target);
      return;
    }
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
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
      {fragments?.map((fragment) => (
        <span
          key={fragment.id}
          className={cn(
            "animate-drift-slow absolute text-xs font-medium whitespace-nowrap text-foreground blur-[20px] transition-opacity ease-out",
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

function AIStatusWidget({ rotationIndex }: { rotationIndex: number }) {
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
        AI Active
      </span>
      <span className="text-muted-foreground text-[11px]">Live Intelligence Engine</span>
      <span
        key={rotationIndex}
        className="animate-in fade-in text-primary/80 text-[11px] font-medium duration-700"
      >
        {mockAiStatusRotation[rotationIndex]}
      </span>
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
 * replay), then gets a brief, opacity-only "still thinking" pulse whenever
 * `pulseSignal` changes (wired to the Activity Panel's rotating Current
 * Task) — deliberately not a `key` remount, so the drawn ring never resets.
 */
function ConfidenceRing({ value, pulseSignal }: { value: number; pulseSignal: number }) {
  const gradientId = useId();
  const [drawn, setDrawn] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  const isFirstSignal = useRef(true);

  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (isFirstSignal.current) {
      isFirstSignal.current = false;
      return;
    }
    setPulsing(true);
    const timeout = setTimeout(() => setPulsing(false), 800);
    return () => clearTimeout(timeout);
  }, [pulseSignal]);

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - (drawn ? value : 0) / 100);

  return (
    <div className={cn("relative flex size-16 shrink-0 items-center justify-center", pulsing && "animate-confidence-pulse")}>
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
      <span className="absolute text-sm font-semibold tabular-nums text-[color-mix(in_oklch,var(--gold)_85%,var(--muted-foreground)_15%)] drop-shadow-[0_0_15px_color-mix(in_oklch,var(--gold)_45%,transparent)]">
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

function AIActivityPanel({
  taskIndex,
  updatedAgo,
  marketsScanned,
  newsProcessed,
  signalsGenerated,
  portfolioEvaluated,
}: {
  taskIndex: number;
  updatedAgo: string;
  marketsScanned: number;
  newsProcessed: number;
  signalsGenerated: number;
  portfolioEvaluated: number;
}) {
  const metrics = [
    { label: "Markets Scanned", value: marketsScanned },
    { label: "News Processed", value: newsProcessed },
    { label: "Signals Generated", value: signalsGenerated },
    { label: "Portfolio Evaluated", value: portfolioEvaluated },
  ];

  return (
    <div className="absolute top-28 -right-3 z-20 hidden w-60 lg:block xl:-right-8">
      <div className="border-border/60 bg-card/70 relative overflow-hidden rounded-2xl border p-5 shadow-[0_3px_14px_-2px_rgba(0,0,0,0.5),0_36px_72px_-24px_rgba(0,0,0,0.6)] backdrop-blur-2xl">
        <div
          aria-hidden="true"
          className="via-foreground/30 pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent to-transparent"
        />
        <p className="font-heading text-[15px] font-bold tracking-tight">AI Activity</p>
        <dl className="mt-3.5 flex flex-col gap-2.5">
          {metrics.map((metric) => (
            <div key={metric.label} className="flex items-center justify-between text-xs">
              <dt className="text-muted-foreground">{metric.label}</dt>
              <dd className="font-bold tabular-nums">{metric.value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        <div className="border-border/50 mt-3.5 border-t pt-3">
          <p className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
            Current Task
          </p>
          <p
            key={taskIndex}
            className="animate-in fade-in text-primary mt-1 text-sm font-semibold duration-700"
          >
            {mockAiActivityTasks[taskIndex]}
          </p>
        </div>
        <p className="text-muted-foreground mt-3 text-[10px]">Updated {updatedAgo}</p>
      </div>
    </div>
  );
}

/**
 * The dashboard Hero, reimagined as an AI Operating Center rather than a
 * search-first SaaS hero: a compact (~460px), always-alive composition that
 * communicates the AI has already been working before the user arrived.
 * Client-only because the living status, ambient background, and Activity
 * Panel all depend on rotation/ticking/count-up state — page.tsx stays a
 * server component and just renders this as a leaf.
 */
export function AIOperatingCenter() {
  const statusIndex = useRotatingIndex(mockAiStatusRotation.length, 4500);
  const taskIndex = useRotatingIndex(mockAiActivityTasks.length, 5000);
  const heroUpdatedAgo = useLiveAgo(24);
  const activityUpdatedAgo = useLiveAgo(18);
  const reducedMotion = usePrefersReducedMotion();
  const countUpDuration = reducedMotion ? 0 : 1400;

  const marketsScanned = useCountUp(mockAiActivity.marketsScanned, countUpDuration);
  const newsProcessed = useCountUp(mockAiActivity.newsProcessed, countUpDuration);
  const signalsGenerated = useCountUp(mockAiActivity.signalsGenerated, countUpDuration);
  const portfolioEvaluated = useCountUp(mockAiActivity.portfolioEvaluated, countUpDuration);

  return (
    <section
      aria-label="AI Operating Center"
      className="border-border/40 bg-card/40 shadow-elevation-md relative isolate mx-auto w-full max-w-5xl overflow-visible rounded-3xl border px-4 py-10 backdrop-blur-xl sm:px-8 lg:py-12"
    >
      <BackgroundIntelligence pool={mockAiIntelligenceFragments} />
      <AIStatusWidget rotationIndex={statusIndex} />

      <div
        style={{ animationDelay: "260ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 relative z-10 flex flex-col items-center gap-4 pt-10 text-center duration-1000 sm:pt-6"
      >
        <h1 className="font-heading text-3xl font-semibold sm:text-4xl">Today&apos;s Intelligence</h1>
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
            <ConfidenceRing value={mockAiOperatingCenter.confidenceScore} pulseSignal={taskIndex} />
            <span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
              AI Confidence
            </span>
          </div>
        </div>

        <div className="mt-1 w-full max-w-lg opacity-85 transition-opacity duration-500 hover:opacity-100 focus-within:opacity-100">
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
          <ConclusionPill icon={Clock} label="Updated" value={heroUpdatedAgo} />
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

      <AIActivityPanel
        taskIndex={taskIndex}
        updatedAgo={activityUpdatedAgo}
        marketsScanned={marketsScanned}
        newsProcessed={newsProcessed}
        signalsGenerated={signalsGenerated}
        portfolioEvaluated={portfolioEvaluated}
      />
    </section>
  );
}
