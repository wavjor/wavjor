import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { AddPositionButton } from "@/components/portfolio/add-position-button";
import { PortfolioMetrics } from "@/components/portfolio/portfolio-metrics";
import { HoldingsTable } from "@/components/portfolio/holdings-table";
import { AllocationBar } from "@/components/portfolio/allocation-bar";
import { PortfolioInsightsPanel } from "@/components/portfolio/portfolio-insights";

export const metadata: Metadata = { title: "Portfolio Tracker" };

export default function PortfolioPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Portfolio Tracker"
        description="Your holdings, allocation, and AI-scored portfolio health."
        action={<AddPositionButton />}
      />
      <PortfolioMetrics />
      <HoldingsTable />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AllocationBar />
        <PortfolioInsightsPanel />
      </div>
    </div>
  );
}
