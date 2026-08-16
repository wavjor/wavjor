"use client";

import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ActionBadge } from "@/components/decision/action-badge";
import { ConfidenceLabel } from "@/components/decision/confidence-label";
import { FreshnessPill } from "@/components/decision/freshness-badge";
import { cn } from "@/lib/utils";
import type { OpportunityItem } from "@/features/opportunities/types";

/**
 * Final Design Implementation Pass — the one compact row every Opportunities
 * list item renders as (replaces the previous heavy card grid). Prioritizes
 * exactly what the design spec asks for: SYMBOL, ACTION, SHORT REASON,
 * CONFIDENCE, FRESHNESS — never long thesis text, technical indicators, or
 * evidence blocks (those live in the drawer). The whole row is clickable;
 * `extraSignalsCount` renders a compact "N more signals" indicator instead
 * of duplicating the same asset across a wall of rows.
 */
export function OpportunityRow({
  item,
  onOpenDetail,
  extraSignalsCount = 0,
}: {
  item: OpportunityItem;
  onOpenDetail: () => void;
  extraSignalsCount?: number;
}) {
  const { presentation } = item;
  // `DIRECTLY_AFFECTS_YOU` always means a held position — see
  // `radar-intelligence-presentation.ts`'s `buildRelevanceExplanation`
  // (both its own branches say "You own"/"You currently hold").
  const owned = presentation.personalRelevance?.relevanceClass === "DIRECTLY_AFFECTS_YOU";
  const action = presentation.humanAction;

  return (
    <button
      type="button"
      onClick={onOpenDetail}
      data-testid="opportunity-row"
      data-symbol={presentation.symbol ?? "market"}
      className="group border-border/60 bg-card hover:border-primary/30 hover:bg-card/80 flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-all duration-200"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="flex w-20 shrink-0 flex-col gap-0.5">
          <span className="text-foreground text-sm font-semibold tracking-wide">
            {presentation.symbol ?? "Market"}
          </span>
          {owned && (
            <Badge variant="outline" className="w-fit text-[9px]">
              Owned
            </Badge>
          )}
        </div>

        {action ? (
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
            <ActionBadge label={action.label} tone={action.tone} className="w-fit shrink-0" />
            <p className="text-muted-foreground min-w-0 truncate text-sm">{action.reason}</p>
          </div>
        ) : (
          <p className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
            {presentation.decisionGuidance?.explanation ?? presentation.whyOnRadar}
          </p>
        )}
      </div>

      <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
        {action && (
          <ConfidenceLabel percent={action.confidencePercent} label={action.confidenceLabel} />
        )}
        {presentation.actionFreshness && presentation.lastEvaluatedAt && (
          <FreshnessPill
            state={presentation.actionFreshness.state}
            observedAt={presentation.lastEvaluatedAt}
          />
        )}
      </div>

      {extraSignalsCount > 0 && (
        <span className="text-muted-foreground/70 hidden shrink-0 text-xs whitespace-nowrap lg:inline">
          +{extraSignalsCount} more signal{extraSignalsCount === 1 ? "" : "s"}
        </span>
      )}

      <ChevronRight
        className={cn(
          "text-muted-foreground/50 group-hover:text-muted-foreground size-4 shrink-0 transition-colors",
        )}
        aria-hidden="true"
      />
    </button>
  );
}
