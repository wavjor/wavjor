import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { cn, formatCurrency } from "@/lib/utils";
import type {
  PortfolioHealthState,
  PortfolioIntelligenceV2,
} from "@/features/portfolio-intelligence/dashboard-types";

const HEALTH_BADGE_VARIANT: Record<PortfolioHealthState, "profit" | "outline" | "loss" | "destructive"> = {
  HEALTHY: "profit",
  WATCH: "outline",
  NEEDS_ATTENTION: "loss",
  HIGH_RISK: "destructive",
};

/**
 * WAVJOR — Dashboard Portfolio Summary + Portfolio Intelligence V2, Part 3.
 *
 * Purely presentational — `intelligence` arrives already fully composed by
 * `composePortfolioIntelligenceV2()` (`dashboard-composer.ts`); this
 * component never ranks, filters, or recomputes anything. ONE coherent
 * surface (five sub-sections separated by dividers, matching the rest of
 * the Dashboard's "typography + border, not a card grid" language) rather
 * than five disconnected report cards.
 *
 * Mobile priority (Health -> Wallet/P&L live in `PortfolioSummary` ->
 * Needs Attention) falls out of plain DOM order here: Health leads this
 * section, Needs Attention is the very next block.
 */
export function PortfolioIntelligenceV2Section({
  intelligence,
  className,
}: {
  intelligence: PortfolioIntelligenceV2;
  className?: string;
}) {
  const { health, needsAttention, workingHurting, structure, watching, dataAvailability } = intelligence;
  const hasMovers = workingHurting.topContributors.length > 0 || workingHurting.topDetractors.length > 0;

  if (dataAvailability.holdingCount === 0) return null;

  return (
    <section className={cn("flex flex-col gap-6", className)}>
      <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">Portfolio Intelligence</p>

      {/* 1. Portfolio Health */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Badge variant={HEALTH_BADGE_VARIANT[health.state]}>{health.headline}</Badge>
        </div>
        <p className="text-foreground/85 max-w-2xl text-sm leading-relaxed">{health.explanation}</p>
      </div>

      {/* 2. What Needs Attention */}
      {needsAttention.length > 0 && (
        <div className="border-border/40 flex flex-col gap-4 border-t pt-5">
          <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            What needs attention
          </p>
          <div className="flex flex-col gap-4">
            {needsAttention.map((item) => (
              <div key={item.category} className="flex flex-col gap-1">
                <p className="text-foreground text-sm font-semibold">{item.label}</p>
                <p className="text-foreground/80 text-sm leading-relaxed">{item.issue}</p>
                <p className="text-muted-foreground text-xs leading-relaxed">{item.whyItMatters}</p>
                {item.watching && (
                  <p className="text-muted-foreground/70 text-xs italic">Watching: {item.watching}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. What's Working / What's Hurting */}
      {hasMovers && (
        <div className="border-border/40 grid grid-cols-1 gap-4 border-t pt-5 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              What&apos;s working
            </p>
            {workingHurting.topContributors.length === 0 ? (
              <p className="text-muted-foreground text-xs">No positive contributors right now.</p>
            ) : (
              workingHurting.topContributors.map((mover) => (
                <div key={mover.symbol} className="flex flex-col gap-0.5">
                  <p className="flex items-baseline gap-2">
                    <span className="text-foreground text-sm font-semibold">{mover.symbol}</span>
                    <span className="text-gain text-sm font-semibold tabular-nums">
                      +{formatCurrency(mover.amount)}
                    </span>
                  </p>
                  <p className="text-muted-foreground text-xs">{mover.contextLabel}</p>
                </div>
              ))
            )}
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
              What&apos;s hurting
            </p>
            {workingHurting.topDetractors.length === 0 ? (
              <p className="text-muted-foreground text-xs">No detractors right now.</p>
            ) : (
              workingHurting.topDetractors.map((mover) => (
                <div key={mover.symbol} className="flex flex-col gap-0.5">
                  <p className="flex items-baseline gap-2">
                    <span className="text-foreground text-sm font-semibold">{mover.symbol}</span>
                    <span className="text-loss text-sm font-semibold tabular-nums">
                      {formatCurrency(mover.amount)}
                    </span>
                  </p>
                  <p className="text-muted-foreground text-xs">{mover.contextLabel}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 4. Portfolio Structure */}
      {structure.length > 0 && (
        <div className="border-border/40 flex flex-col gap-3 border-t pt-5">
          <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            Portfolio structure
          </p>
          <div className="grid grid-cols-1 gap-x-8 gap-y-2.5 sm:grid-cols-2">
            {structure.map((insight) => (
              <div key={insight.topic} className="flex flex-col gap-0.5">
                <p className="text-foreground text-xs font-semibold">{insight.label}</p>
                <p className="text-muted-foreground text-xs leading-relaxed">{insight.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. What Wavjor Is Watching */}
      {watching.length > 0 && (
        <div className="border-border/40 flex flex-col gap-2 border-t pt-5">
          <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
            What Wavjor is watching
          </p>
          <ul className="flex flex-col gap-1.5">
            {watching.map((item) => (
              <li key={item.label} className="text-foreground/80 text-sm leading-relaxed">
                {item.description}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex justify-end text-xs">
        <Link href="/portfolio" className="text-intelligence font-semibold hover:underline">
          Open Portfolio Tracker
        </Link>
      </div>
    </section>
  );
}
