import type { Metadata } from "next";
import { DEV_PREVIEW_PROFILE, isDevPreviewEnabled } from "@/lib/dev-preview";
import { createClient } from "@/lib/supabase/server";
import { mockMarketOverview, mockPortfolioSummary } from "@/lib/mock-dashboard-data";
import { PortfolioSummaryCard } from "@/components/dashboard/portfolio-summary-card";
import { MarketOverviewCard } from "@/components/dashboard/market-overview-card";
import { AIInsightCard } from "@/components/dashboard/ai-insight-card";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const displayName = isDevPreviewEnabled ? DEV_PREVIEW_PROFILE.full_name : await getDisplayName();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{displayName ? `, ${displayName}` : ""}
        </h1>
        <p className="text-muted-foreground">
          Here&apos;s what&apos;s happening with your account.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <PortfolioSummaryCard summary={mockPortfolioSummary} />
        <MarketOverviewCard instruments={mockMarketOverview} />
        <AIInsightCard />
      </div>
    </div>
  );
}

async function getDisplayName() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .single();

  return profile?.full_name || user.email;
}
