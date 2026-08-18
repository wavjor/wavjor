import Link from "next/link";
import { cn, formatCurrency, formatPercent, formatRelativeTime } from "@/lib/utils";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import type { RadarOwnedItem } from "@/features/radar-tracking/types";

/**
 * Radar Experience V1 (Phase 4) — "Owned" column row. Every field is read
 * straight off `RadarOwnedItem` (Phase 3's composer) — no formatting logic
 * beyond number/date display; the underlying action/reason text is the
 * exact `HumanActionPresentation` every other surface (Portfolio, Today)
 * already renders.
 */
export function RadarOwnedRow({ item }: { item: RadarOwnedItem }) {
  const isPositivePnl = item.position.pnlValue >= 0;

  return (
    <Link
      href={`/radar?symbol=${encodeURIComponent(item.symbol)}`}
      className="border-border/30 hover:bg-muted/30 flex flex-col gap-1.5 border-b px-1 py-3 text-sm last:border-b-0"
    >
      <p className="flex items-baseline gap-1.5">
        <span className="text-foreground font-semibold">{item.symbol}</span>
        {item.presentation && (
          <span
            className={cn(
              "text-xs font-semibold",
              HUMAN_ACTION_TONE_TEXT_CLASS[item.presentation.tone],
            )}
          >
            {item.presentation.label.toUpperCase()}
          </span>
        )}
      </p>
      <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
        {item.presentation?.reason ?? "Not yet evaluated."}
      </p>
      <p className="text-foreground/80 text-xs tabular-nums">
        {formatCurrency(item.position.value)} · {item.position.weightPercent.toFixed(1)}% ·{" "}
        <span className={isPositivePnl ? "text-gain" : "text-loss"}>
          {isPositivePnl ? "+" : ""}
          {formatCurrency(item.position.pnlValue)} ({formatPercent(item.position.pnlPercent)})
        </span>
      </p>
      {item.lastTransition && (
        <p className="text-muted-foreground/70 text-[11px]">
          {formatRelativeTime(item.lastTransition.occurredAt)} · {item.lastTransition.subheadline}
        </p>
      )}
    </Link>
  );
}
