"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { OpportunityCard } from "@/components/opportunities/opportunity-card";
import { OpportunityRow } from "@/components/opportunities/opportunity-row";
import { OpportunityQuickFilters } from "@/components/opportunities/opportunity-quick-filters";
import {
  DEFAULT_QUICK_FILTERS,
  collapseBySymbol,
  filterOpportunities,
  groupOpportunities,
  hasActiveQuickFilter,
  resolveOpportunitiesEmptyStateCopy,
  type QuickFilters,
} from "@/components/opportunities/opportunities-feed-helpers";
import type { OpportunityItem, OpportunityScope } from "@/features/opportunities/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Final Design Implementation Pass — the "fast prioritized action queue."
 * Replaces the previous Primary/Early-Signal card grid with three dynamic
 * groups (Needs Attention / Watch / Other) of compact `OpportunityRow`s,
 * computed client-side by `groupOpportunities` purely from fields the server
 * already returned — see that function's own doc comment for why this is
 * presentation-only and never a ranking change. Quick filters (Action/Owned/
 * Freshness/search) are also client-side over the same already-fetched
 * `items`; the server's scope/sort query contract is untouched. When a
 * search or quick filter is active, grouping gives way to one flat filtered
 * list (still collapsed by symbol) — grouping into a confusing near-empty
 * "Needs Attention" bucket only makes sense for the default, unfiltered
 * browse.
 */
export function OpportunitiesFeed({
  items,
  featured,
  hasMore,
  nextPageUrl,
  totalMatching,
  hasActiveFilters,
  clearFiltersUrl,
  isFiltered,
  scope = "ALL",
  isScopeOnlyFilter = false,
}: {
  items: OpportunityItem[];
  featured: OpportunityItem | null;
  hasMore: boolean;
  nextPageUrl: string;
  totalMatching: number;
  hasActiveFilters: boolean;
  clearFiltersUrl: string;
  isFiltered: boolean;
  scope?: OpportunityScope;
  /** `true` when `scope` is the only active filter (no thesis/action/risk/quality narrowing) — see `SCOPE_ONLY_EMPTY_COPY`'s doc comment. */
  isScopeOnlyFilter?: boolean;
}) {
  const [selected, setSelected] = useState<RadarIntelligencePresentation | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickFilters, setQuickFilters] = useState<QuickFilters>(DEFAULT_QUICK_FILTERS);
  const [otherExpanded, setOtherExpanded] = useState(false);

  function handleOpenDetail(presentation: RadarIntelligencePresentation) {
    setSelected(presentation);
    setDrawerOpen(true);
  }

  const quickFilterActive = hasActiveQuickFilter(quickFilters);
  const filteredItems = useMemo(() => filterOpportunities(items, quickFilters), [items, quickFilters]);
  const groups = useMemo(() => groupOpportunities(filteredItems), [filteredItems]);
  const flatCollapsed = useMemo(() => collapseBySymbol(filteredItems), [filteredItems]);

  const showFeatured = featured && !hasActiveFilters && !quickFilterActive;

  if (items.length === 0 && !showFeatured) {
    const { message, showClearFilters } = resolveOpportunitiesEmptyStateCopy({
      scope,
      isFiltered,
      isScopeOnlyFilter,
    });
    return (
      <div className="border-border/40 flex flex-col items-center gap-3 rounded-2xl border border-dashed py-16 text-center">
        <p className="text-foreground/80 text-sm">{message}</p>
        {showClearFilters && (
          <Link href={clearFiltersUrl} className="text-primary text-sm font-semibold">
            Clear filters
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {showFeatured && (
        <OpportunityCard item={featured} featured onOpenDetail={() => handleOpenDetail(featured.presentation)} />
      )}

      <OpportunityQuickFilters filters={quickFilters} onChange={setQuickFilters} />

      <p className="text-muted-foreground self-end text-xs tabular-nums">
        Showing {filteredItems.length} of {totalMatching}
      </p>

      {filteredItems.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          No opportunities match these quick filters.
        </p>
      ) : quickFilterActive ? (
        <div className="flex flex-col gap-2">
          {flatCollapsed.map(({ item, extraSignalsCount }) => (
            <OpportunityRow
              key={item.situation.radarSituationId}
              item={item}
              extraSignalsCount={extraSignalsCount}
              onOpenDetail={() => handleOpenDetail(item.presentation)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-8">
          {groups.NEEDS_ATTENTION.length > 0 && (
            <OpportunityGroupSection
              title="Needs attention"
              items={collapseBySymbol(groups.NEEDS_ATTENTION)}
              onOpenDetail={handleOpenDetail}
            />
          )}

          {groups.WATCH.length > 0 && (
            <OpportunityGroupSection
              title="Watch"
              items={collapseBySymbol(groups.WATCH)}
              onOpenDetail={handleOpenDetail}
            />
          )}

          {groups.OTHER.length > 0 && (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => setOtherExpanded((value) => !value)}
                className="text-muted-foreground/80 hover:text-foreground flex w-fit items-center gap-1.5 text-[13px] font-bold tracking-[0.1em] uppercase transition-colors"
              >
                Other ({groups.OTHER.length})
                <ChevronDown
                  className={otherExpanded ? "size-3.5 rotate-180 transition-transform" : "size-3.5 transition-transform"}
                  aria-hidden="true"
                />
              </button>
              {otherExpanded && (
                <div className="flex flex-col gap-2">
                  {collapseBySymbol(groups.OTHER).map(({ item, extraSignalsCount }) => (
                    <OpportunityRow
                      key={item.situation.radarSituationId}
                      item={item}
                      extraSignalsCount={extraSignalsCount}
                      onOpenDetail={() => handleOpenDetail(item.presentation)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {hasMore ? (
        <Link
          href={nextPageUrl}
          className="border-border/50 hover:border-primary/30 hover:text-foreground text-muted-foreground self-center rounded-full border px-5 py-2 text-sm font-semibold transition-colors"
        >
          Load more
        </Link>
      ) : (
        items.length > 0 && (
          <p className="text-muted-foreground/70 self-center text-xs">
            Wavjor is still scanning — no other setups currently meet the required evidence
            threshold.
          </p>
        )
      )}

      <RadarIntelligenceDrawer
        presentation={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  );
}

function OpportunityGroupSection({
  title,
  items,
  onOpenDetail,
}: {
  title: string;
  items: { item: OpportunityItem; extraSignalsCount: number }[];
  onOpenDetail: (presentation: RadarIntelligencePresentation) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">{title}</h2>
      <div className="flex flex-col gap-2">
        {items.map(({ item, extraSignalsCount }) => (
          <OpportunityRow
            key={item.situation.radarSituationId}
            item={item}
            extraSignalsCount={extraSignalsCount}
            onOpenDetail={() => onOpenDetail(item.presentation)}
          />
        ))}
      </div>
    </div>
  );
}
