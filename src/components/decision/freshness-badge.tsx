import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/lib/utils";
import type { HumanActionFreshnessState } from "@/features/human-action-engine/action-freshness";

/**
 * Final Design Implementation Pass — "Fresh · 18m ago" / "Stale · 22h ago".
 * `FRESH`/`AGING` read as the unremarkable default (muted, not colored —
 * nothing to draw attention to); `STALE`/`VERY_STALE` get the amber/coral
 * treatment because that's the state a user actually needs to notice. An
 * optional `explanation` line (only rendered when supplied) is the "short
 * human explanation" the design spec asks for on stale/error states —
 * callers pass real, honest copy, never invented here.
 */
const STATE_LABEL: Record<HumanActionFreshnessState, string> = {
  FRESH: "Fresh",
  AGING: "Aging",
  STALE: "Stale",
  VERY_STALE: "Very stale",
};

const STATE_CLASS: Record<HumanActionFreshnessState, string> = {
  FRESH: "text-muted-foreground",
  AGING: "text-muted-foreground",
  STALE: "text-action-wait",
  VERY_STALE: "text-loss",
};

export function FreshnessBadge({
  state,
  observedAt,
  explanation,
  className,
}: {
  state: HumanActionFreshnessState;
  observedAt: string;
  /** Short, honest, human explanation — rendered only for STALE/VERY_STALE, per the design spec. Never fabricated by this component. */
  explanation?: string;
  className?: string;
}) {
  const isStale = state === "STALE" || state === "VERY_STALE";
  return (
    <div className={cn("flex flex-col gap-0.5", className)}>
      <span className={cn("text-xs font-medium", STATE_CLASS[state])}>
        {STATE_LABEL[state]} · {formatRelativeTime(observedAt)}
      </span>
      {isStale && explanation && <p className="text-muted-foreground text-xs leading-relaxed">{explanation}</p>}
    </div>
  );
}

/** Compact pill form — for row-level use (Opportunities/Today rows) where a full two-line block doesn't fit. */
export function FreshnessPill({ state, observedAt, className }: { state: HumanActionFreshnessState; observedAt: string; className?: string }) {
  const isStale = state === "STALE" || state === "VERY_STALE";
  return (
    <Badge
      variant="outline"
      className={cn("border-transparent", isStale ? "bg-loss/10 text-loss" : "text-muted-foreground", className)}
    >
      {STATE_LABEL[state]} · {formatRelativeTime(observedAt)}
    </Badge>
  );
}
