"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";
import { buildWhatMattersFindings } from "@/components/dashboard/intelligence-surface-helpers";
import type { IntelligenceFinding } from "@/components/dashboard/intelligence-types";
import { CATEGORY_ACCENT_CLASS } from "@/components/dashboard/intelligence-kind-meta";
import { IntelligenceSignalDrawer } from "@/components/dashboard/intelligence-signal-drawer";

/** The generic portfolio-wide/market-wide entity labels `IntelligenceFinding.title` can carry — not a specific asset, so not worth a card's small entity chip (the category label already says "PORTFOLIO RISK"/"MARKET"). */
const GENERIC_ENTITY_TITLES = new Set(["Portfolio", "Market"]);

const GRID_CLASS_BY_COUNT: Record<2 | 3, string> = {
  2: "grid grid-cols-1 gap-5 sm:grid-cols-2",
  3: "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3",
};

function FindingCard({
  finding,
  index,
  onSelect,
}: {
  finding: IntelligenceFinding;
  index: number;
  onSelect: (finding: IntelligenceFinding) => void;
}) {
  const showEntity = !GENERIC_ENTITY_TITLES.has(finding.title);

  return (
    <button
      type="button"
      onClick={() => onSelect(finding)}
      style={{ animationDelay: `${index * 80}ms` }}
      className="group animate-in fade-in slide-in-from-bottom-1 border-border/50 hover:border-border/90 relative flex h-full flex-col gap-3 rounded-2xl border bg-white/[0.02] p-5 text-left duration-300 hover:-translate-y-0.5 hover:bg-white/[0.035] focus-visible:ring-ring/50 focus-visible:ring-2 focus-visible:outline-none"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase">
          <span className={CATEGORY_ACCENT_CLASS[finding.category]}>{finding.category}</span>
          {showEntity && (
            <span className="text-muted-foreground/60 font-medium normal-case tracking-normal">
              · {finding.title}
            </span>
          )}
        </span>
        <span
          className={cn(
            "shrink-0 text-[10px] font-semibold tracking-wide uppercase",
            finding.badgeTone === "gain" && "text-gain",
            finding.badgeTone === "loss" && "text-loss",
            finding.badgeTone === "neutral" && "text-muted-foreground",
          )}
        >
          {finding.badge}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        <p className="text-foreground text-base leading-snug font-semibold">
          {finding.description}
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {finding.detail ?? finding.description}
        </p>
      </div>

      <span className="text-intelligence mt-1 inline-flex items-center gap-1.5 text-sm font-semibold">
        View details
        <ArrowRight
          className="size-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-1"
          aria-hidden="true"
        />
      </span>
    </button>
  );
}

/**
 * "What Matters to You Today" — the Dashboard's curated, diversity-aware
 * insight surface. Consumes the Wavjor Intelligence Brain's own ranked,
 * already-non-suppressed output (`buildWhatMattersFindings()`,
 * `intelligence-surface-helpers.ts`) — never a second Intelligence Engine/
 * Brain run, never an AI call. Renders at most
 * `MAX_WHAT_MATTERS_FINDINGS` (3) cards, never padded: 1 or 2 genuinely
 * distinct findings render as 1 or 2 cards, and zero renders a calm empty
 * state rather than a fabricated placeholder.
 *
 * `getWavjorIntelligenceAction()` derives holdings/watchlist/alerts itself
 * server-side, so this component fetches once on mount — the ONLY client
 * fetch of the Brain pipeline on the Dashboard now that the standalone
 * "Next Consideration" section (which used to fetch this same action a
 * second, independent time) no longer exists.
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
        setFindings(buildWhatMattersFindings(result.context, result.memory, result.reasoning));
        setHasError(false);
      }
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSelect(finding: IntelligenceFinding) {
    setSelected(finding);
    setDrawerOpen(true);
  }

  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <div className="flex flex-col gap-1.5">
        <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
          What matters to you today
        </p>
        <p className="text-foreground/80 text-sm leading-relaxed">
          Only the highest-signal changes for your portfolio and watchlist.
        </p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : hasError ? (
        <p className="text-muted-foreground text-sm">
          Wavjor couldn&apos;t refresh your intelligence feed right now.
        </p>
      ) : !findings || findings.length === 0 ? (
        <div className="border-border/40 flex flex-col gap-1.5 border-t pt-5">
          <p className="text-foreground/80 text-sm">Nothing needs your attention right now.</p>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Wavjor is still monitoring your portfolio and watchlist.
          </p>
        </div>
      ) : findings.length === 1 ? (
        <div className="max-w-2xl">
          <FindingCard finding={findings[0]} index={0} onSelect={handleSelect} />
        </div>
      ) : (
        <div className={GRID_CLASS_BY_COUNT[findings.length as 2 | 3]}>
          {findings.map((finding, index) => (
            <FindingCard key={finding.id} finding={finding} index={index} onSelect={handleSelect} />
          ))}
        </div>
      )}

      <IntelligenceSignalDrawer finding={selected} open={drawerOpen} onOpenChange={setDrawerOpen} />
    </section>
  );
}
