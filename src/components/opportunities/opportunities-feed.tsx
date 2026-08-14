"use client";

import { useState } from "react";
import Link from "next/link";
import { RadarIntelligenceDrawer } from "@/components/dashboard/radar-intelligence-drawer";
import { OpportunityCard } from "@/components/opportunities/opportunity-card";
import { resolveOpportunitiesEmptyStateCopy } from "@/components/opportunities/opportunities-feed-helpers";
import type { OpportunityItem, OpportunityScope } from "@/features/opportunities/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Opportunities Quality/UX V1 — a PRESENTATION tier split, not a second
 * qualification gate (see `service.ts`'s `classifyPresentationTier`). Every
 * item in `items` is equally real and equally accessible; this only decides
 * which of the two headings it renders under and how much card detail it
 * gets. Splitting client-side (rather than the server returning two arrays)
 * keeps `service.ts`'s contract simple — `items` stays one ranked list, the
 * tier tag travels with each item.
 *
 * Client-only for the shared "Why Wavjor thinks this" drawer interaction —
 * `items`/`featured` arrive fully computed from the server (`page.tsx`),
 * this component never fetches anything itself. One drawer instance shared
 * by the featured card and every grid card, exactly like `WavjorRadar`'s
 * own single-drawer pattern.
 */
/**
 * Opportunities V2 — `scope` alone (no thesis/action/risk/quality filter)
 * gets its own honest empty-state copy rather than being folded into the
 * generic "these filters are too narrow" message. This matters most for
 * `MARKET_WIDE`: by construction (see `personal-relevance/classifier.ts`'s
 * `resolveRelevanceClass` and `discovery-bridge/eligibility.ts`'s own doc
 * comment — a non-qualifying candidate is never bridged into Radar for
 * anyone), that scope is usually sparse or empty even with zero other
 * filters applied. Telling a user "clear filters" when scope is the only
 * filter and clearing it just leaves Market Wide would be actively
 * misleading, since it implies a narrower combination is at fault.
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

  function handleOpenDetail(presentation: RadarIntelligencePresentation) {
    setSelected(presentation);
    setDrawerOpen(true);
  }

  const showFeatured = featured && !hasActiveFilters;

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
          <Link href={clearFiltersUrl} className="text-intelligence text-sm font-semibold">
            Clear filters
          </Link>
        )}
      </div>
    );
  }

  const primaryItems = items.filter((item) => item.tier === "PRIMARY");
  const earlySignalItems = items.filter((item) => item.tier === "EARLY_SIGNAL");

  return (
    <div className="flex flex-col gap-8">
      {showFeatured && (
        <OpportunityCard item={featured} featured onOpenDetail={() => handleOpenDetail(featured.presentation)} />
      )}

      <p className="text-muted-foreground -mb-4 self-end text-xs">
        Showing {items.length} of {totalMatching}
      </p>

      <div className="flex flex-col gap-4">
        <h2 className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
          Best opportunities right now
        </h2>

        {primaryItems.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No higher-confidence setups currently stand out.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {primaryItems.map((item) => (
              <OpportunityCard
                key={item.situation.radarSituationId}
                item={item}
                onOpenDetail={() => handleOpenDetail(item.presentation)}
              />
            ))}
          </div>
        )}
      </div>

      {earlySignalItems.length > 0 && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-foreground/85 text-[13px] font-bold tracking-[0.12em] uppercase">
              Early signals Wavjor is watching
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed">
              These setups are still developing and need more evidence.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {earlySignalItems.map((item) => (
              <OpportunityCard
                key={item.situation.radarSituationId}
                item={item}
                compact
                onOpenDetail={() => handleOpenDetail(item.presentation)}
              />
            ))}
          </div>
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

      <RadarIntelligenceDrawer
        presentation={selected}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
      />
    </div>
  );
}
