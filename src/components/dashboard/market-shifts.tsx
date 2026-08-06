import { cn } from "@/lib/utils";
import { buildEnvironmentSignals, type EnvironmentSignal } from "@/lib/environment-signals";
import type { MarketQuote } from "@/lib/market-data";

const DIRECTION_ARROW: Record<EnvironmentSignal["direction"], string> = {
  up: "↑",
  down: "↓",
  neutral: "→",
};

const DIRECTION_CLASS: Record<EnvironmentSignal["direction"], string> = {
  up: "text-gain",
  down: "text-loss",
  neutral: "text-muted-foreground",
};

/**
 * "What Changed?" — rebuilt as a compact, open signal strip instead of a
 * boxed `MarketOverviewCard`/`EnvironmentCard`. Real `getMarketIndices()`
 * quotes, translated via the shared `buildEnvironmentSignals()` (also used
 * by `intelligence-surface.tsx`'s headline market-shift finding, so the two
 * never disagree). Horizontal strip on desktop, stacked rows on mobile — no
 * Card wrapper.
 */
export function MarketShifts({
  instruments,
  className,
}: {
  instruments: MarketQuote[];
  className?: string;
}) {
  const signals = buildEnvironmentSignals(instruments);
  if (signals.length === 0) return null;

  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        What changed?
      </p>
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-3">
        {signals.map((signal, index) => (
          <div
            key={signal.id}
            style={{ animationDelay: `${index * 80}ms` }}
            className="animate-in fade-in slide-in-from-bottom-1 flex flex-col gap-1 duration-500"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-foreground text-sm font-semibold tracking-wide uppercase">
                {signal.label}
              </span>
              <span
                className={cn(
                  "flex items-center gap-1 text-sm font-semibold",
                  DIRECTION_CLASS[signal.direction],
                )}
              >
                {signal.direction !== "neutral" && (
                  <span
                    className={cn(
                      "animate-glow-pulse size-1.5 rounded-full",
                      signal.direction === "up" ? "bg-gain" : "bg-loss",
                    )}
                    aria-hidden="true"
                  />
                )}
                <span aria-hidden="true">{DIRECTION_ARROW[signal.direction]}</span>
                {signal.strengthLabel}
              </span>
            </div>
            <p className="text-muted-foreground text-xs leading-relaxed">{signal.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
