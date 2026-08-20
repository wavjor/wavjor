"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Layers, Search, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadarColumn } from "@/components/radar/radar-column";
import { RadarOwnedRow } from "@/components/radar/radar-owned-row";
import { RadarOpportunityRow } from "@/components/radar/radar-opportunity-row";
import { RadarCandidateRow } from "@/components/radar/radar-candidate-row";
import type {
  RadarCandidateItem,
  RadarOpportunityItem,
  RadarOwnedItem,
} from "@/features/radar-tracking/types";

/**
 * Radar Experience V1 (Phase 4) — the 3-tier board. Desktop: 3 columns side
 * by side (`lg:grid-cols-3`). Mobile: the SAME three column bodies, one per
 * accessible tab (Base UI `Tabs` — real keyboard/screen-reader tab
 * semantics, not a touch-gesture-only pager, per this phase's own
 * accessibility requirement) rather than a bespoke swipe implementation —
 * this app has no swipe/carousel library and none was added for this.
 */
/** The three valid Radar sections — also the Tabs values and the desktop scroll-anchor ids (`radar-${section}`). Today's "see full plan"/"see all" links deep-link here via `?section=`. */
type RadarSection = "owned" | "opportunities" | "candidates";

function isRadarSection(value: string | null): value is RadarSection {
  return value === "owned" || value === "opportunities" || value === "candidates";
}

export function RadarBoard({
  owned,
  opportunities,
  candidates,
}: {
  owned: RadarOwnedItem[];
  opportunities: RadarOpportunityItem[];
  candidates: RadarCandidateItem[];
}) {
  const searchParams = useSearchParams();
  const rawSection = searchParams.get("section");
  const section = isRadarSection(rawSection) ? rawSection : null;

  // Product Shell / Legacy Cleanup Pass — Today's section links land here as
  // `?section=owned`/`?section=candidates`. The desktop grid has no tabs to
  // switch, so it scrolls the matching column into view instead; the mobile
  // Tabs below reads the same param as its initial value.
  useEffect(() => {
    if (!section) return;
    const target = document.getElementById(`radar-${section}`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [section]);

  function renderOwnedColumn(id?: string) {
    return (
      <RadarColumn
        id={id}
        title="Owned"
        count={owned.length}
        emptyState={<EmptyState icon={Layers} title="You don't have any active positions yet." />}
      >
        {owned.map((item) => (
          <RadarOwnedRow key={item.symbol} item={item} />
        ))}
      </RadarColumn>
    );
  }

  function renderOpportunitiesColumn(id?: string) {
    return (
      <RadarColumn
        id={id}
        title="Notable Changes & Opportunities"
        count={opportunities.length}
        emptyState={
          <EmptyState
            icon={Sparkles}
            title="Nothing new today"
            description="Radar keeps scanning the market."
          />
        }
      >
        {opportunities.map((item) => (
          <RadarOpportunityRow key={item.symbol} item={item} />
        ))}
      </RadarColumn>
    );
  }

  function renderCandidatesColumn(id?: string) {
    return (
      <RadarColumn
        id={id}
        title="Candidates"
        count={candidates.length}
        emptyState={
          <EmptyState
            icon={Search}
            title="You haven't added anything to track yet."
            description="Search for an asset above and add it to your candidates."
          />
        }
      >
        {candidates.map((item) => (
          <RadarCandidateRow key={item.symbol} item={item} />
        ))}
      </RadarColumn>
    );
  }

  return (
    <>
      <div className="hidden gap-6 lg:grid lg:grid-cols-3">
        {renderOwnedColumn("radar-owned")}
        {renderOpportunitiesColumn("radar-opportunities")}
        {renderCandidatesColumn("radar-candidates")}
      </div>

      <Tabs defaultValue={section ?? "owned"} className="lg:hidden">
        <TabsList className="w-full">
          <TabsTrigger value="owned">Owned</TabsTrigger>
          <TabsTrigger value="opportunities">Opportunities</TabsTrigger>
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
        </TabsList>
        <TabsContent value="owned">{renderOwnedColumn()}</TabsContent>
        <TabsContent value="opportunities">{renderOpportunitiesColumn()}</TabsContent>
        <TabsContent value="candidates">{renderCandidatesColumn()}</TabsContent>
      </Tabs>
    </>
  );
}
