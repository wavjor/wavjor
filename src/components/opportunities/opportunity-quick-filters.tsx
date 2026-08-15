"use client";

import { Search } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  QuickActionFilter,
  QuickFilters,
  QuickFreshnessFilter,
  QuickOwnedFilter,
} from "@/components/opportunities/opportunities-feed-helpers";

const ACTION_LABEL: Record<QuickActionFilter, string> = {
  ANY: "Any action",
  BUY: "Buy / Add",
  SELL: "Sell / Reduce",
  WAIT: "Wait",
  HOLD: "Hold",
};

const OWNED_LABEL: Record<QuickOwnedFilter, string> = {
  ANY: "All assets",
  OWNED: "Owned only",
};

const FRESHNESS_LABEL: Record<QuickFreshnessFilter, string> = {
  ANY: "Any freshness",
  FRESH: "Fresh only",
  AGING_OR_OLDER: "Aging or older",
};

/**
 * Final Design Implementation Pass — replaces the previous 5-control
 * server-driven advanced-filter toolbar (Sort/Thesis/Action/Risk fit/Setup
 * quality) with exactly what the design spec asks for: Action, Owned,
 * Freshness, and search. Purely client-side over the already-fetched feed —
 * see `opportunities-feed-helpers.ts`'s `filterOpportunities` doc comment for
 * why this never touches the server query contract. Sort is no longer a
 * separate control: the NEEDS ATTENTION / WATCH / OTHER grouping in
 * `opportunities-feed.tsx` already puts the most actionable items first.
 */
export function OpportunityQuickFilters({
  filters,
  onChange,
  className,
}: {
  filters: QuickFilters;
  onChange: (next: QuickFilters) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="relative min-w-[160px] flex-1 sm:max-w-[220px]">
        <Search
          className="text-muted-foreground/60 pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="text"
          value={filters.search}
          onChange={(event) => onChange({ ...filters, search: event.target.value })}
          placeholder="Search symbol"
          aria-label="Search opportunities by symbol"
          className="border-border/60 bg-card placeholder:text-muted-foreground/50 focus-visible:ring-primary/40 h-8 w-full rounded-lg border pr-2 pl-8 text-sm outline-none focus-visible:ring-2"
        />
      </div>

      <Select value={filters.action} onValueChange={(value) => onChange({ ...filters, action: value as QuickActionFilter })}>
        <SelectTrigger aria-label="Filter by action" className="h-8 w-auto min-w-[128px] text-xs">
          <SelectValue>{(value: QuickActionFilter) => ACTION_LABEL[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(ACTION_LABEL) as QuickActionFilter[]).map((value) => (
            <SelectItem key={value} value={value}>
              {ACTION_LABEL[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={filters.owned} onValueChange={(value) => onChange({ ...filters, owned: value as QuickOwnedFilter })}>
        <SelectTrigger aria-label="Filter by ownership" className="h-8 w-auto min-w-[108px] text-xs">
          <SelectValue>{(value: QuickOwnedFilter) => OWNED_LABEL[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(OWNED_LABEL) as QuickOwnedFilter[]).map((value) => (
            <SelectItem key={value} value={value}>
              {OWNED_LABEL[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={filters.freshness}
        onValueChange={(value) => onChange({ ...filters, freshness: value as QuickFreshnessFilter })}
      >
        <SelectTrigger aria-label="Filter by freshness" className="h-8 w-auto min-w-[128px] text-xs">
          <SelectValue>{(value: QuickFreshnessFilter) => FRESHNESS_LABEL[value]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(FRESHNESS_LABEL) as QuickFreshnessFilter[]).map((value) => (
            <SelectItem key={value} value={value}>
              {FRESHNESS_LABEL[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
