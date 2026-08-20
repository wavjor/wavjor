import Link from "next/link";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { EmptyState } from "@/components/ui/empty-state";
import { Layers } from "lucide-react";
import type { RadarOwnedItem } from "@/features/radar-tracking/types";

/**
 * Today Experience V1 (Phase 5) — "Your Portfolio Plan," Layer 1 of Today's
 * Plan. `items` is already pre-selected/prioritized by
 * `selectTodayPortfolioPlan()` (max 3) — this component only renders.
 *
 * Product Shell / Legacy Cleanup Pass — each row now opens the SAME Radar
 * Detail sheet Radar's own board links to (`/radar?symbol=`), reusing that
 * one navigation mechanism rather than building a second detail view. Rows
 * are real `<Link>`s (mouse + keyboard + focus-visible, no nested
 * interactive controls) with a thin divider and hover/focus tint instead of
 * a bordered card, per the visual-hierarchy pass.
 */
export function TodayPortfolioPlan({
  items,
  totalOwnedEligible,
}: {
  items: RadarOwnedItem[];
  /** How many owned items WOULD have qualified before the max-3 cap — drives the "see full plan" link. */
  totalOwnedEligible: number;
}) {
  return (
    <section className="flex flex-col gap-4">
      <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
        Your Portfolio Plan
      </p>

      {items.length === 0 ? (
        <EmptyState icon={Layers} title="You don't have any active positions yet." />
      ) : (
        <div className="flex flex-col">
          {items.map((item) => (
            <Link
              key={item.symbol}
              href={`/radar?symbol=${encodeURIComponent(item.symbol)}`}
              className="border-border/40 hover:bg-muted/30 focus-visible:ring-primary/40 flex flex-col gap-1.5 border-b py-4 outline-none first:pt-0 last:border-b-0 focus-visible:ring-2"
            >
              <p className="flex items-baseline gap-1.5">
                <span className="text-foreground font-semibold">{item.symbol}</span>
                {item.presentation && (
                  <span
                    className={cn(
                      "text-sm font-semibold",
                      HUMAN_ACTION_TONE_TEXT_CLASS[item.presentation.tone],
                    )}
                  >
                    — {item.presentation.label}
                  </span>
                )}
              </p>
              {item.presentation && (
                <p className="text-foreground/80 text-sm leading-relaxed">
                  {item.presentation.reason}
                </p>
              )}
              <p className="text-foreground/90 text-sm tabular-nums">
                {formatCurrency(item.position.value)} · {item.position.weightPercent.toFixed(1)}% ·{" "}
                <span className={item.position.pnlValue >= 0 ? "text-gain" : "text-loss"}>
                  {item.position.pnlValue >= 0 ? "+" : ""}
                  {formatCurrency(item.position.pnlValue)} (
                  {formatPercent(item.position.pnlPercent)})
                </span>
              </p>
            </Link>
          ))}
        </div>
      )}

      {totalOwnedEligible > items.length && (
        <Link
          href="/radar?section=owned"
          className="text-gold w-fit text-xs font-semibold hover:underline"
        >
          See your full portfolio plan
        </Link>
      )}
    </section>
  );
}
