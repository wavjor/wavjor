"use client";

import { useState } from "react";
import Link from "next/link";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { OpportunityCard } from "@/components/opportunities/opportunity-card";
import type { OpportunityItem } from "@/features/opportunities/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Client-only for the shared "Why Wavjor thinks this" drawer interaction —
 * `items`/`featured` arrive fully computed from the server (`page.tsx`),
 * this component never fetches anything itself. One drawer instance shared
 * by the featured card and every grid card, exactly like `WavjorRadar`'s
 * own single-drawer pattern.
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
}: {
  items: OpportunityItem[];
  featured: OpportunityItem | null;
  hasMore: boolean;
  nextPageUrl: string;
  totalMatching: number;
  hasActiveFilters: boolean;
  clearFiltersUrl: string;
  isFiltered: boolean;
}) {
  const [selected, setSelected] = useState<RadarIntelligencePresentation | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function handleOpenDetail(presentation: RadarIntelligencePresentation) {
    setSelected(presentation);
    setDrawerOpen(true);
  }

  const showFeatured = featured && !hasActiveFilters;

  if (items.length === 0 && !showFeatured) {
    return (
      <div className="border-border/40 flex flex-col items-center gap-3 rounded-2xl border border-dashed py-16 text-center">
        <p className="text-foreground/80 text-sm">
          {isFiltered
            ? "No opportunities match these filters."
            : "No setups currently meet Wavjor's attention threshold. Wavjor is continuing to scan."}
        </p>
        {isFiltered && (
          <Link href={clearFiltersUrl} className="text-intelligence text-sm font-semibold">
            Clear filters
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {showFeatured && (
        <div className="max-w-2xl">
          <OpportunityCard item={featured} featured onOpenDetail={() => handleOpenDetail(featured.presentation)} />
        </div>
      )}

      <div className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
            Best opportunities right now
          </p>
          <p className="text-muted-foreground text-xs">
            Showing {items.length} of {totalMatching}
          </p>
        </div>

        {items.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No other setups currently meet the required evidence threshold.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {items.map((item) => (
              <OpportunityCard
                key={item.situation.radarSituationId}
                item={item}
                onOpenDetail={() => handleOpenDetail(item.presentation)}
              />
            ))}
          </div>
        )}

        {hasMore ? (
          <Link
            href={nextPageUrl}
            className="border-border/50 hover:border-intelligence/30 hover:text-foreground text-muted-foreground self-center rounded-full border px-5 py-2 text-sm font-semibold transition-colors"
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
      </div>

      <RadarIntelligenceDrawer
        presentation={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  );
}
