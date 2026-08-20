import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { HUMAN_ACTION_TONE_TEXT_CLASS } from "@/components/dashboard/human-action-tone";
import { TONE_BY_ACTION } from "@/features/human-action-engine/presentation";
import { cn, formatRelativeTime } from "@/lib/utils";
import {
  ACTIVITY_CATEGORY_LABEL,
  ACTIVITY_SEVERITY_BADGE_VARIANT,
  ACTIVITY_SEVERITY_LABEL,
} from "@/components/activity/activity-copy";
import type { ActivityEvent } from "@/features/activity/types";

/**
 * Final Design Implementation Pass / Product Shell Legacy Cleanup Pass —
 * one Activity timeline row. Real data only: `title`/`summary`/`severity`/
 * `category` all come straight from `features/activity/mappers.ts`'s
 * already-computed `ActivityEvent`, this only decides layout and color. A
 * `DECISION_EVENT` (a real action change) gets tone-colored text via the
 * same `TONE_BY_ACTION`/`HUMAN_ACTION_TONE_TEXT_CLASS` every other decision
 * surface uses; a `RADAR_HISTORY` row (thesis/evidence change, no action
 * change) shows its plain category label instead — never invents a tone for
 * something that isn't a decision.
 *
 * List row (thin divider, no per-row card border) instead of a card grid —
 * asset+date first, the PLAN CHANGE (`title`) reads strongest, the natural
 * explanation (`summary`) second, technical category/severity labels last
 * and quietest so they inform rather than dominate the row.
 */
export function ActivityRow({ event }: { event: ActivityEvent }) {
  const toneClass = event.actionAtEvent
    ? HUMAN_ACTION_TONE_TEXT_CLASS[TONE_BY_ACTION[event.actionAtEvent]]
    : undefined;
  const showSeverityBadge = event.severity === "HIGH" || event.severity === "CRITICAL";

  return (
    <Link
      href={`/assets/${event.symbol}`}
      className="group border-border/40 hover:bg-muted/30 focus-visible:ring-primary/40 flex w-full flex-col gap-1 border-b py-3 outline-none last:border-b-0 focus-visible:ring-2"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-foreground text-sm font-semibold tracking-wide">{event.symbol}</span>
        <span className="text-muted-foreground/70 shrink-0 text-xs tabular-nums">
          {formatRelativeTime(event.occurredAt)}
        </span>
      </div>

      <p className={cn("text-sm font-semibold", toneClass ?? "text-foreground/90")}>
        {event.title}
      </p>

      <p className="text-muted-foreground text-sm leading-relaxed">{event.summary}</p>

      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Badge variant="outline" className="text-[10px] opacity-70">
          {ACTIVITY_CATEGORY_LABEL[event.category]}
        </Badge>
        {showSeverityBadge && (
          <Badge variant={ACTIVITY_SEVERITY_BADGE_VARIANT[event.severity]} className="text-[10px]">
            {ACTIVITY_SEVERITY_LABEL[event.severity]}
          </Badge>
        )}
      </div>
    </Link>
  );
}
