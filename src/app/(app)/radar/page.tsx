import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { RadarSearch } from "@/components/radar/radar-search";
import { RadarBoard } from "@/components/radar/radar-board";
import { RadarDetailSheet } from "@/components/radar/radar-detail-sheet";
import { getRadarDetailState, getRadarTrackingData } from "@/features/radar-tracking/service";

export const metadata: Metadata = { title: "Radar" };

/**
 * Radar Experience V1 (Phase 4) — `/radar`: search + 3-tier board (Owned /
 * Notable Changes & Opportunities / Candidates) + a URL-driven (`?symbol=`)
 * detail Sheet. Both reads (`getRadarTrackingData()`, and
 * `getRadarDetailState()` only when a symbol is in the URL) are Phase 3's
 * own read-model composer — this page performs no decision-engine call of
 * its own. A brand-new top-level route (not a rewrite of the existing
 * `/watchlist`/`/opportunities` pages) — nav wiring/retirement is Phase 8's
 * job, not this one's.
 */
export default async function RadarPage({
  searchParams,
}: {
  searchParams: Promise<{ symbol?: string }>;
}) {
  const params = await searchParams;
  const symbol = params.symbol ?? null;

  const [data, detail] = await Promise.all([
    getRadarTrackingData(),
    symbol ? getRadarDetailState(symbol) : Promise.resolve(null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Radar"
        description="What Wavjor is watching, for you and for the market."
      />

      <RadarSearch />

      <RadarBoard
        owned={data.owned}
        opportunities={data.opportunities}
        candidates={data.candidates}
      />

      <RadarDetailSheet detail={detail} />
    </div>
  );
}
