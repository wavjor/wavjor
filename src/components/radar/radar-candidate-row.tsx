import Link from "next/link";
import { cn, formatRelativeTime } from "@/lib/utils";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import type { RadarCandidateItem } from "@/features/radar-tracking/types";

/** Radar Experience V1 (Phase 4) — "Candidates" column row (`watchlist_items`, reused per Phase 3's decision). */
export function RadarCandidateRow({ item }: { item: RadarCandidateItem }) {
  return (
    <Link
      href={`/radar?symbol=${encodeURIComponent(item.symbol)}`}
      className="border-border/30 hover:bg-muted/30 flex flex-col gap-1.5 border-b px-1 py-3 text-sm last:border-b-0"
    >
      <p className="flex items-baseline gap-1.5">
        <span className="text-foreground font-semibold">{item.symbol}</span>
        {item.presentation ? (
          <span
            className={cn(
              "text-xs font-semibold",
              HUMAN_ACTION_TONE_TEXT_CLASS[item.presentation.tone],
            )}
          >
            {item.presentation.label.toUpperCase()}
          </span>
        ) : (
          <span className="text-muted-foreground text-xs font-semibold">NOT YET EVALUATED</span>
        )}
      </p>
      <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">
        {item.presentation?.reason ?? "Radar hasn't evaluated this symbol yet."}
      </p>
      {item.presentation?.watchNext[0] && (
        <p className="text-foreground/70 text-xs">Waiting for: {item.presentation.watchNext[0]}</p>
      )}
      <p className="text-muted-foreground/70 text-[11px]">
        Last checked: {item.lastCheckedAt ? formatRelativeTime(item.lastCheckedAt) : "never"}
      </p>
    </Link>
  );
}
