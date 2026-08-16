import { formatCurrency } from "@/lib/utils";
import type { PortfolioIntelligenceV2 } from "@/features/portfolio-intelligence/v2-types";

/**
 * WAVJOR — Portfolio Page Redesign, Part 2.4 "Portfolio Intelligence".
 *
 * Purely presentational — `intelligence` arrives already fully composed by
 * `composePortfolioIntelligenceV2()` (`features/portfolio-intelligence/v2-composer.ts`,
 * via `service.ts`'s `getPortfolioPageData()`); this component never ranks,
 * filters, or recomputes anything. Deliberately does NOT render
 * `intelligence.health`/`intelligence.needsAttention` — those live in
 * `PortfolioOverview`/`NeedsAttentionSection` higher on this same page, so
 * showing them again here would repeat the same fact twice ("avoid
 * repeating What Needs Attention" — this task's own instruction). Three
 * clear sub-sections, not one flat report: What's Working/Hurting,
 * Portfolio Structure, What Wavjor Is Watching.
 */
export function PortfolioIntelligenceSection({ intelligence }: { intelligence: PortfolioIntelligenceV2 }) {
  const { workingHurting, structure, watching, dataAvailability } = intelligence;
  const hasMovers = workingHurting.topContributors.length > 0 || workingHurting.topDetractors.length > 0;

  if (dataAvailability.holdingCount === 0) return null;

  return (
    <section className="flex flex-col gap-6">
      <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">Portfolio Intelligence</p>

      {/* A. What's Working / What's Hurting */}
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground/70 text-[10px] font-semibold tracking-[0.1em] uppercase">
          What&apos;s working / what&apos;s hurting
        </p>
        {hasMovers ? (
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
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
        ) : (
          <p className="text-muted-foreground text-xs">No contributors or detractors to show yet.</p>
        )}
      </div>

      {/* B. Portfolio Structure */}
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

      {/* C. What Wavjor Is Watching */}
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
    </section>
  );
}
