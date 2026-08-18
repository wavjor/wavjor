import Link from "next/link";
import { formatRelativeTime } from "@/lib/utils";
import { HUMAN_ACTION_LABEL } from "@/features/human-action-engine/types";
import type { RadarOpportunityItem } from "@/features/radar-tracking/types";

/**
 * Radar Experience V1 (Phase 4) — "Notable Changes & Opportunities" column
 * row. Owned assets never appear here (Phase 3's composer already excludes
 * them). `recommendedAmount` is always `null` in V1 (Human Action Engine
 * does no position sizing) — the "Recommended" line only ever names the
 * action, never a dollar figure, per Phase 3's own honesty rule.
 */
export function RadarOpportunityRow({ item }: { item: RadarOpportunityItem }) {
  return (
    <Link
      href={`/radar?symbol=${encodeURIComponent(item.symbol)}`}
      className="border-border/30 hover:bg-muted/30 flex flex-col gap-1.5 border-b px-1 py-3 text-sm last:border-b-0"
    >
      <p className="flex items-baseline gap-1.5">
        <span className="text-foreground font-semibold">{item.symbol}</span>
        <span className="text-gold text-xs font-semibold">{item.transition.subheadline}</span>
      </p>
      <p className="text-muted-foreground line-clamp-2 text-xs leading-relaxed">{item.reason}</p>
      <p className="text-foreground/70 text-xs">{item.whyImportantLabel}</p>
      <p className="text-foreground/80 text-xs">
        Recommended:{" "}
        <span className="font-medium">{HUMAN_ACTION_LABEL[item.recommendedAction]}</span>
      </p>
      <p className="text-muted-foreground/70 text-[11px]">
        {formatRelativeTime(item.transition.occurredAt)}
      </p>
    </Link>
  );
}
