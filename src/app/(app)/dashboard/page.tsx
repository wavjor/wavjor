import type { Metadata } from "next";
import { Newspaper, Plus } from "lucide-react";
import { DEV_PREVIEW_PROFILE } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { mockMarketOverview, mockMarketStatus } from "@/lib/mock-dashboard-data";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MarketOverviewCard } from "@/components/dashboard/market-overview-card";
import { MarketPulse } from "@/components/dashboard/market-pulse";
import { AIInsightCard } from "@/components/dashboard/ai-insight-card";
import { AIOperatingCenter } from "@/components/dashboard/ai-operating-center";
import { PortfolioIntelligence } from "@/components/dashboard/portfolio-intelligence";
import { PortfolioPerformanceChart } from "@/components/dashboard/portfolio-performance-chart";
import { SmartAlerts } from "@/components/dashboard/smart-alerts";
import { AllocationBar } from "@/components/portfolio/allocation-bar";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const displayName = await getDisplayName();

  const marketsOpen = mockMarketStatus === "open";

  return (
    <div className="flex flex-col">
      <div className="animate-in fade-in slide-in-from-bottom-1 flex flex-col gap-4 duration-500">
        <PageHeader
          title={`Welcome back${displayName ? `, ${displayName}` : ""}`}
          description="Your AI has already reviewed the markets — here's today's briefing."
          action={
            <div className="flex items-center gap-3">
              <Badge variant={marketsOpen ? "profit" : "outline"}>
                {marketsOpen ? "Markets open" : "Markets closed"}
              </Badge>
              <Button disabled>
                <Plus className="size-4" aria-hidden="true" />
                New alert
              </Button>
            </div>
          }
        />

        <AIOperatingCenter />
      </div>

      <div
        style={{ animationDelay: "80ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 mt-10 duration-500"
      >
        <PortfolioIntelligence />
      </div>

      <div
        style={{ animationDelay: "160ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 mt-8 grid grid-cols-1 gap-6 duration-500 lg:grid-cols-5"
      >
        <PortfolioPerformanceChart className="lg:col-span-3" />
        <AIInsightCard className="lg:col-span-2" />
      </div>

      <div
        style={{ animationDelay: "190ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 mt-8 duration-500"
      >
        <AllocationBar />
      </div>

      <div
        style={{ animationDelay: "220ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 mt-8 duration-500"
      >
        <MarketPulse />
      </div>

      <div
        style={{ animationDelay: "280ms" }}
        className="animate-in fade-in slide-in-from-bottom-1 mt-12 grid grid-cols-1 gap-6 duration-500 lg:grid-cols-5"
      >
        <MarketOverviewCard
          instruments={mockMarketOverview}
          title="Watchlist"
          description="Your tracked instruments — demo data for now."
        />
        <div className="col-span-full flex flex-col gap-6 lg:col-span-2">
          <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
            <CardHeader>
              <CardTitle>News</CardTitle>
              <CardDescription>AI-curated market headlines.</CardDescription>
            </CardHeader>
            <CardContent>
              <EmptyState
                icon={Newspaper}
                title="No news yet"
                description="Relevant market headlines will appear here once this is connected."
              />
            </CardContent>
          </Card>
          <SmartAlerts />
        </div>
      </div>
    </div>
  );
}

async function getDisplayName() {
  const { user, isPreview, supabase } = await resolveSession();

  if (isPreview) return DEV_PREVIEW_PROFILE.full_name;
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .single();

  return profile?.full_name || user.email;
}
