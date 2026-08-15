import type { Metadata } from "next";
import { LineChart, Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AddPositionButton } from "@/components/portfolio/add-position-button";
import { PortfolioSwitcher } from "@/components/portfolio/portfolio-switcher";
import { PortfolioMetrics } from "@/components/portfolio/portfolio-metrics";
import { HoldingsTable } from "@/components/portfolio/holdings-table";
import { AllocationBar } from "@/components/portfolio/allocation-bar";
import { PortfolioInsightsPanel } from "@/components/portfolio/portfolio-insights";
import { PortfolioIntelligenceInsights } from "@/components/portfolio/portfolio-intelligence-insights";

export const metadata: Metadata = { title: "Portfolio Tracker" };

export default function PortfolioPage() {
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
      <PortfolioMetrics />
      {/* Final Design Implementation Pass — position-health/risk-first:
          concentration/risk observations lead, ahead of the raw holdings
          list and the allocation/AI-optimizer row below. No new data, just
          reordered relative to the previous value-first layout. */}
      <PortfolioIntelligenceInsights />
      <HoldingsTable />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <AllocationBar />
        <PortfolioInsightsPanel />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="bg-card/70 shadow-md backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Performance</CardTitle>
            <CardDescription>How this portfolio&apos;s value has moved over time.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={LineChart}
              title="No performance history yet"
              description="Performance history will appear as your portfolio builds history."
            />
          </CardContent>
        </Card>
        <Card className="bg-card/70 shadow-md backdrop-blur-xl">
          <CardHeader>
            <CardTitle>Transaction history</CardTitle>
            <CardDescription>A record of every buy and sell.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={Receipt}
              title="Transaction history isn't tracked yet"
              description="Individual buy/sell activity will appear here in a future update."
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
