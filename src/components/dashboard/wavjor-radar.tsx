import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RadarCandidate } from "@/components/dashboard/wavjor-radar-helpers";

function RadarCard({ candidate, index }: { candidate: RadarCandidate; index: number }) {
  const accentClass =
    candidate.source === "brain-opportunity" ? "text-opportunity" : "text-intelligence";

  return (
    <div
      style={{ animationDelay: `${index * 80}ms` }}
      className="group animate-in fade-in slide-in-from-bottom-1 border-border/50 hover:border-opportunity/25 hover:shadow-edge-opportunity relative flex h-full flex-col gap-3 rounded-2xl border bg-white/[0.02] p-5 duration-300 hover:-translate-y-0.5 hover:bg-white/[0.035]"
    >
      <div className="flex items-start justify-between gap-3">
        <span className={cn("text-[11px] font-semibold tracking-[0.14em] uppercase", accentClass)}>
          {candidate.symbol ?? "Market"}
        </span>
        <span className="text-muted-foreground shrink-0 text-[10px] font-semibold tracking-wide uppercase">
          {candidate.significanceLabel}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1.5">
        <p className="text-foreground text-base leading-snug font-semibold">{candidate.headline}</p>
        <p className="text-muted-foreground text-sm leading-relaxed">{candidate.relevanceReason}</p>
        {(candidate.thesisLabel || candidate.causeLabel) && (
          <p className="text-muted-foreground/80 text-xs">
            {[candidate.thesisLabel, candidate.causeLabel].filter(Boolean).join(" · ")}
          </p>
        )}
        {candidate.riskMismatchLabel && (
          <p className="text-gold text-xs font-medium">{candidate.riskMismatchLabel}</p>
        )}
        {candidate.trustCaveat && (
          <p className="text-muted-foreground/70 text-xs italic">{candidate.trustCaveat}</p>
        )}
      </div>

      {candidate.href ? (
        <Link
          href={candidate.href}
          className={cn(
            "group/cta mt-1 inline-flex items-center gap-1.5 text-sm font-semibold",
            accentClass,
          )}
        >
          {candidate.ctaLabel}
          <ArrowRight
            className="size-3.5 shrink-0 transition-transform duration-200 group-hover/cta:translate-x-1"
            aria-hidden="true"
          />
        </Link>
      ) : (
        <span className="text-muted-foreground mt-1 text-sm font-semibold">
          {candidate.ctaLabel}
        </span>
      )}
    </div>
  );
}

const GRID_CLASS_FOR_TWO = "grid grid-cols-1 gap-5 sm:grid-cols-2";

/**
 * "Wavjor Radar" — an exploratory "what's worth a closer look" surface,
 * deliberately distinct from "What Matters to You Today"'s risk/importance
 * framing (no risk color, no priority badge — a small significance label
 * and a restrained cyan/purple accent instead). Purely presentational:
 * `candidates` is already fully selected/capped/deduplicated by
 * `wavjor-radar-helpers.ts`'s `buildRadarCandidates()` before this
 * component ever sees it — server-computed once in `page.tsx` from the
 * SAME Background Intelligence + Brain results every other Dashboard
 * section already reads, so this component needs no client fetch and no
 * "use client" at all.
 */
export function WavjorRadar({
  candidates,
  className,
}: {
  candidates: RadarCandidate[];
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-5", className)}>
      <div className="flex flex-col gap-1.5">
        <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
          Wavjor Radar
        </p>
        <p className="text-foreground/80 text-sm leading-relaxed">
          Developments worth a closer look.
        </p>
      </div>

      {candidates.length === 0 ? (
        <div className="border-border/40 flex items-center gap-2.5 border-t pt-4">
          <span
            className="relative flex size-1.5 shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            <span className="bg-muted-foreground/40 absolute inset-0 rounded-full blur-[1px]" />
            <span className="bg-muted-foreground/60 relative inline-flex size-1.5 rounded-full" />
          </span>
          <p className="text-muted-foreground text-sm leading-relaxed">
            No new developments stand out right now — Wavjor is continuing to watch.
          </p>
        </div>
      ) : candidates.length === 1 ? (
        <div className="max-w-2xl">
          <RadarCard candidate={candidates[0]} index={0} />
        </div>
      ) : (
        <div className={GRID_CLASS_FOR_TWO}>
          {candidates.map((candidate, index) => (
            <RadarCard key={candidate.id} candidate={candidate} index={index} />
          ))}
        </div>
      )}
    </section>
  );
}
