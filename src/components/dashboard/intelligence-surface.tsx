"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";
import type {
  IntelligenceSignal,
  IntelligenceStory,
  SignalEvidence,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type {
  CompoundFinding,
  ConflictFinding,
  Decision,
  RankedFinding,
} from "@/features/intelligence-engine/brain/types";
import type { IntelligenceFinding } from "@/components/dashboard/intelligence-types";
import { KIND_COLOR, KIND_ICON, KIND_LABEL } from "@/components/dashboard/intelligence-kind-meta";
import { IntelligenceSignalDrawer } from "@/components/dashboard/intelligence-signal-drawer";

/** Honest, generic fallback for "why Wavjor surfaced this" — only used when the Brain's own Decision Engine reason is unavailable (Brain execution failed, or this row came from the pre-Brain story fallback). Never fabricates a specific reason it doesn't have. */
const GENERIC_WHY_SURFACED =
  "Wavjor's Intelligence Engine flagged this from your real portfolio, watchlist, and market data.";

function evidenceToReasons(evidence: SignalEvidence[]): string[] {
  return evidence.map(
    (item) =>
      `${item.metric}: ${item.value}${item.unit ?? ""}${item.timeframe ? ` (${item.timeframe})` : ""}`,
  );
}

/** Pull the first evidence item whose metric name matches (e.g. "weight"/"allocation") and parse its leading percent — real, already-computed evidence, never a guess. */
function extractPercentFromEvidence(evidence: SignalEvidence[]): number | null {
  const match = evidence.find((item) => /weight|allocation/i.test(item.metric));
  if (!match) return null;
  const parsed = Number.parseFloat(match.value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The Brain's own `SHOW_ON_DASHBOARD` decision reason for this finding — a real, deterministic sentence from `buildDecisionsForFinding()`, never re-derived here. Falls back to an honest generic sentence when there's no matching decision (Brain unavailable, or this is a pre-Brain story fallback row). */
function whySurfacedFor(findingId: string, decisions: Decision[]): string {
  const decision = decisions.find(
    (item) => item.findingId === findingId && item.action === "SHOW_ON_DASHBOARD",
  );
  return decision?.reason ?? GENERIC_WHY_SURFACED;
}

function signalById(signals: IntelligenceSignal[], id: string): IntelligenceSignal | null {
  return signals.find((signal) => signal.id === id) ?? null;
}

function storyToFinding(story: IntelligenceStory, decisions: Decision[]): IntelligenceFinding {
  const symbol = story.primaryEntity.symbol;
  return {
    id: story.id,
    kind:
      story.direction === "positive"
        ? "opportunity"
        : story.direction === "negative"
          ? "consideration"
          : "market-shift",
    findingKind: "story",
    title: symbol ?? story.primaryEntity.label,
    badge: story.priorityBand,
    badgeTone:
      story.direction === "positive" ? "gain" : story.direction === "negative" ? "loss" : "neutral",
    description: story.headline,
    detail: story.summary === story.headline ? null : story.summary,
    reasons: evidenceToReasons(story.evidence),
    evidence: story.evidence,
    weightPercent: extractPercentFromEvidence(story.evidence),
    href: symbol ? `/assets/${symbol}` : null,
    confidence: story.confidence,
    signalCount: story.signalIds.length,
    conflict: null,
    whySurfaced: whySurfacedFor(story.id, decisions),
  };
}

function compoundToFinding(compound: CompoundFinding, decisions: Decision[]): IntelligenceFinding {
  const symbol = compound.entity.symbol;
  return {
    id: compound.id,
    kind: "risk-pattern",
    findingKind: "compound",
    title: symbol ?? compound.entity.label,
    badge: compound.priorityBand,
    badgeTone: "loss",
    description: compound.headline,
    detail: compound.summary === compound.headline ? null : compound.summary,
    reasons: evidenceToReasons(compound.evidence),
    evidence: compound.evidence,
    weightPercent: extractPercentFromEvidence(compound.evidence),
    href: symbol ? `/assets/${symbol}` : null,
    confidence: compound.confidence,
    signalCount: compound.signalIds.length,
    conflict: null,
    whySurfaced: whySurfacedFor(compound.id, decisions),
  };
}

/** Both real sides come from looking up the conflict's own `signalIds` in `context.signals` — never fabricated, and never a resolution of which side "wins". */
function conflictToFinding(
  conflict: ConflictFinding,
  signals: IntelligenceSignal[],
  decisions: Decision[],
): IntelligenceFinding {
  const symbol = conflict.entity.symbol;
  const [idA, idB] = conflict.signalIds;
  const signalA = signalById(signals, idA);
  const signalB = signalById(signals, idB);
  const conflictSides =
    signalA && signalB
      ? {
          sideA: { headline: signalA.headline, description: signalA.description },
          sideB: { headline: signalB.headline, description: signalB.description },
        }
      : null;

  return {
    id: conflict.id,
    kind: "conflict",
    findingKind: "conflict",
    title: symbol ?? conflict.entity.label,
    badge: conflict.priorityBand,
    badgeTone: "neutral",
    description: conflict.headline,
    detail: conflict.summary === conflict.headline ? null : conflict.summary,
    reasons: evidenceToReasons(conflict.evidence),
    evidence: conflict.evidence,
    weightPercent: extractPercentFromEvidence(conflict.evidence),
    href: symbol ? `/assets/${symbol}` : null,
    confidence: conflict.confidence,
    signalCount: conflict.signalIds.length,
    conflict: conflictSides,
    whySurfaced: whySurfacedFor(conflict.id, decisions),
  };
}

function rankedEntryToFinding(
  entry: RankedFinding,
  signals: IntelligenceSignal[],
  decisions: Decision[],
): IntelligenceFinding {
  if (entry.kind === "story") return storyToFinding(entry.finding as IntelligenceStory, decisions);
  if (entry.kind === "compound")
    return compoundToFinding(entry.finding as CompoundFinding, decisions);
  return conflictToFinding(entry.finding as ConflictFinding, signals, decisions);
}

/**
 * The primary intelligence surface consumes the Brain's own ranked output
 * (`context.brain.ranked`) when available — already sorted (importance desc,
 * conflict > compound > story tie-break) and already capped to the top 3-5
 * primary findings by the Importance Engine itself (`MAX_PRIMARY_FINDINGS`),
 * so no re-ranking or re-slicing happens here. Suppressed entries (absorbed
 * into a higher-importance finding, or beyond the cap) are filtered out —
 * still real, just not primary display, per the Brain's own contract.
 *
 * Falls back to the plain V1 `context.stories` (identical to this
 * component's pre-Brain behavior) whenever `context.brain` is `null` — the
 * one case `service.ts`'s `buildWavjorIntelligenceContext()` produces if
 * `runBrain()` itself unexpectedly throws. This is the deterministic
 * fallback text path: no AI involved, no Brain involved, just the same real
 * stories the Dashboard always showed.
 */
function buildFindings(context: WavjorIntelligenceContext): IntelligenceFinding[] {
  if (context.brain) {
    const { brain } = context;
    return brain.ranked
      .filter((entry) => !entry.suppressed)
      .map((entry) => rankedEntryToFinding(entry, context.signals, brain.decisions));
  }
  return context.stories.map((story) => storyToFinding(story, []));
}

function SignalRow({
  finding,
  index,
  onSelect,
}: {
  finding: IntelligenceFinding;
  index: number;
  onSelect: (finding: IntelligenceFinding) => void;
}) {
  const Icon = KIND_ICON[finding.kind];

  return (
    <button
      type="button"
      onClick={() => onSelect(finding)}
      style={{ animationDelay: `${index * 90}ms` }}
      className="group animate-in fade-in slide-in-from-bottom-1 border-border/40 -mx-3 grid grid-cols-[auto_1fr_auto] items-start gap-4 rounded-xl border-b px-3 py-5 text-left duration-500 last:border-b-0 hover:bg-white/[0.025] focus-visible:bg-white/[0.025] focus-visible:outline-none"
    >
      <span className="text-muted-foreground/50 pt-1 text-xs font-semibold tabular-nums">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="flex min-w-0 flex-col gap-1.5">
        <span
          className={cn(
            "flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase",
            KIND_COLOR[finding.kind],
          )}
        >
          <Icon className="size-3" aria-hidden="true" />
          {KIND_LABEL[finding.kind]}
        </span>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-foreground text-base font-semibold">{finding.description}</span>
          <span
            className={cn(
              "text-xs font-semibold tracking-wide uppercase tabular-nums",
              finding.badgeTone === "gain" && "text-gain",
              finding.badgeTone === "loss" && "text-loss",
              finding.badgeTone === "neutral" && "text-muted-foreground",
            )}
          >
            {finding.badge}
          </span>
        </div>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {finding.detail ?? finding.description}
        </p>
      </div>
      <ArrowRight
        className="text-muted-foreground/40 group-hover:text-intelligence mt-1 size-4 shrink-0 transition-all duration-200 group-hover:translate-x-1"
        aria-hidden="true"
      />
    </button>
  );
}

/**
 * "Wavjor Intelligence" — the hero of the Dashboard rebuild. Consumes the
 * Wavjor Intelligence Engine's `WavjorIntelligenceContext` (`features/
 * intelligence-engine/`) as its single source of truth — the same context
 * Ask Wavjor now also reads from (see `personal-intelligence/actions.ts`'s
 * `getPersonalAiBriefingAction`) — rather than independently recomputing
 * opportunities/considerations client-side the way the prior Dashboard pass
 * did. `getWavjorIntelligenceAction()` derives holdings/watchlist/alerts
 * itself server-side (`getServerPersonalSummaryInput()`), so this component
 * no longer needs `useLivePortfolio()`/`useWatchlistStore()` just to trigger
 * a refetch — it fetches once on mount, same pattern as `AIInsightCard`.
 *
 * As of the Brain integration, rows are Brain-ranked findings
 * (`buildFindings()`) — plain stories, compound findings, and conflict
 * findings all render through the same row/drawer, falling back to the
 * pre-Brain story list whenever Brain output is unavailable.
 */
export function IntelligenceSurface({ className }: { className?: string } = {}) {
  const [findings, setFindings] = useState<IntelligenceFinding[] | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [selected, setSelected] = useState<IntelligenceFinding | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getWavjorIntelligenceAction().then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setHasError(true);
      } else {
        setFindings(buildFindings(result.context));
        setHasError(false);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const subtitle = useMemo(() => {
    if (isLoading) return "Analyzing your portfolio…";
    if (!findings || findings.length === 0) return "Nothing urgent right now — I'm still watching.";
    return `I found ${findings.length} ${findings.length === 1 ? "thing" : "things"} worth your attention.`;
  }, [isLoading, findings]);

  function handleSelect(finding: IntelligenceFinding) {
    setSelected(finding);
    setDrawerOpen(true);
  }

  return (
    <section className={cn("relative flex flex-col gap-5", className)}>
      <div
        aria-hidden="true"
        className="bg-intelligence/[0.08] animate-ambient-breathe pointer-events-none absolute -top-16 left-1/4 -z-10 size-[420px] rounded-full blur-[120px]"
      />

      <div className="flex flex-col gap-1.5">
        <span className="text-intelligence flex items-center gap-2 text-xs font-semibold tracking-[0.16em] uppercase">
          <Sparkles className="size-3.5" aria-hidden="true" />
          Wavjor Intelligence
        </span>
        <p className="text-foreground text-lg font-medium sm:text-xl">{subtitle}</p>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-4 py-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-5/6" />
        </div>
      ) : hasError ? (
        <p className="text-muted-foreground text-sm">
          Wavjor couldn&apos;t refresh your intelligence feed right now.
        </p>
      ) : !findings || findings.length === 0 ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          Nothing stands out right now. Wavjor is still watching the market for something worth your
          attention.
        </p>
      ) : (
        <div className="flex flex-col">
          {findings.map((finding, index) => (
            <SignalRow key={finding.id} finding={finding} index={index} onSelect={handleSelect} />
          ))}
        </div>
      )}

      <IntelligenceSignalDrawer finding={selected} open={drawerOpen} onOpenChange={setDrawerOpen} />
    </section>
  );
}
