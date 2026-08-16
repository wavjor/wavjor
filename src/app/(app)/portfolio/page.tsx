import type { Metadata } from "next";
import { LineChart, Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { AddPositionButton } from "@/components/portfolio/add-position-button";
import { PortfolioSwitcher } from "@/components/portfolio/portfolio-switcher";
import { PortfolioOverview } from "@/components/portfolio/portfolio-overview";
import { NeedsAttentionSection } from "@/components/portfolio/needs-attention-section";
import { HoldingsTable } from "@/components/portfolio/holdings-table";
import { PortfolioIntelligenceSection } from "@/components/portfolio/portfolio-intelligence-section";
import { AllocationBar } from "@/components/portfolio/allocation-bar";
import { PortfolioAssessment } from "@/components/portfolio/portfolio-assessment";
import { getPortfolioPageData } from "@/features/portfolio-intelligence/service";

export const metadata: Metadata = { title: "Portfolio Tracker" };

/**
 * WAVJOR — Portfolio Page Redesign. `/portfolio`'s role per this task's own
 * framing: "WHAT DOES MY PORTFOLIO MEAN AND WHAT SHOULD I PAY ATTENTION TO?"
 * — the single detailed home for Portfolio Intelligence V2, now that the
 * Dashboard only keeps a concise summary + attention preview (Part 1:
 * "Dashboard Cleanup"). Order matches the redesign's IA exactly: Overview
 * (incl. Portfolio Health) -> What Needs Attention -> Holdings -> Portfolio
 * Intelligence (Working/Hurting, Structure, Watching) -> Performance/History.
 *
 * One server fetch (`getPortfolioPageData()`) composes the canonical
 * `PortfolioIntelligenceV2` once via `composePortfolioIntelligenceV2()` —
 * the SAME composer the Dashboard used before this redesign, so there is
 * still only one version of this logic in the app, just relocated to where
 * it's actually shown.
 */
export default async function PortfolioPage() {
  const data = await getPortfolioPageData();
  const concentrationSummary =
    data.portfolioIntelligenceV2.structure.find((s) => s.topic === "CONCENTRATION")?.description ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Portfolio Tracker"
        description="Your holdings, allocation, and AI-scored portfolio health."
        action={
          <div className="flex items-center gap-2">
            <PortfolioSwitcher />
            <AddPositionButton />
          </div>
        }
      />

      <PortfolioOverview
        health={data.portfolioIntelligenceV2.health}
        deployableCapitalContext={data.deployableCapitalContext}
      />

      <NeedsAttentionSection items={data.portfolioIntelligenceV2.needsAttention} />

      <HoldingsTable snapshots={data.snapshots} />

      <PortfolioIntelligenceSection intelligence={data.portfolioIntelligenceV2} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AllocationBar concentrationSummary={concentrationSummary} />
        <PortfolioAssessment />
      </div>

      {/* Part 7 — compact empty states, never a giant blank panel; these
          sections may naturally expand once real history exists. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="border-border/40 flex items-center gap-3 rounded-xl border bg-card/50 p-4">
          <LineChart className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-foreground text-sm font-semibold">Performance history</p>
            <p className="text-muted-foreground text-xs">Not enough history yet.</p>
          </div>
        </div>
        <div className="border-border/40 flex items-center gap-3 rounded-xl border bg-card/50 p-4">
          <Receipt className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="text-foreground text-sm font-semibold">Transaction history</p>
            <p className="text-muted-foreground text-xs">No tracked transactions yet.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
