import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { DEV_PREVIEW_PROFILE } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { getMarketIndices, isUsMarketSessionOpen } from "@/lib/market-data";
import { getLatestNews } from "@/lib/news-data";
import { buildEnvironmentSignals, strongestEnvironmentSignal } from "@/lib/environment-signals";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NewsList } from "@/components/news/news-list";
import { NewsSkeleton } from "@/components/news/news-skeleton";
import { DashboardAmbient } from "@/components/dashboard/dashboard-ambient";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { PortfolioCommand } from "@/components/dashboard/portfolio-command";
import { IntelligenceSurface } from "@/components/dashboard/intelligence-surface";
import { buildWhatMattersFindings } from "@/components/dashboard/intelligence-surface-helpers";
import { WavjorRadar } from "@/components/dashboard/wavjor-radar";
import { buildRadarCandidates } from "@/components/dashboard/wavjor-radar-helpers";
import { MarketShifts } from "@/components/dashboard/market-shifts";
import { WavjorWatching } from "@/components/dashboard/wavjor-watching";
import { WhileYouWereAway } from "@/components/dashboard/while-you-were-away";
import { DashboardWatchlistCard } from "@/components/dashboard/dashboard-watchlist-card";
import { PersonalMarketInsightsCard } from "@/components/dashboard/personal-market-insights-card";
import { AIInsightCard } from "@/components/dashboard/ai-insight-card";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { AskWavjorFloatingButton } from "@/components/ai/ask-wavjor-floating-button";
import { cn } from "@/lib/utils";
import {
  runAlertCheckForSession,
  runPersonalAlertCheckForSession,
} from "@/features/alerts/trigger-engine";
import { getBackgroundIntelligenceAction } from "@/features/background-intelligence/actions";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";

export const metadata: Metadata = { title: "Dashboard" };

const REVEAL = "animate-in fade-in slide-in-from-bottom-2 duration-700";

export default async function DashboardPage() {
  const [displayName, instruments, , , backgroundIntelligence, intelligenceResult] =
    await Promise.all([
      getDisplayName(),
      getMarketIndices(),
      runAlertCheckForSession(),
      runPersonalAlertCheckForSession(),
      getBackgroundIntelligenceAction(),
      getWavjorIntelligenceAction(),
    ]);

  // The ONE Brain run this Dashboard load performs — "What Matters to You
  // Today" and "Wavjor Radar" both derive from this single
  // `intelligenceResult`, never a second `getWavjorIntelligenceAction()`
  // call each.
  const hasIntelligenceError = "error" in intelligenceResult;
  const whatMattersFindings = hasIntelligenceError
    ? []
    : buildWhatMattersFindings(
        intelligenceResult.context,
        intelligenceResult.memory,
        intelligenceResult.reasoning,
      );
  const radarCandidates = buildRadarCandidates({
    backgroundRadarItems: backgroundIntelligence.radarHighlights,
    context: hasIntelligenceError ? null : intelligenceResult.context,
    excludeFindingIds: new Set(whatMattersFindings.map((finding) => finding.id)),
  });

  const environmentSignals = buildEnvironmentSignals(instruments);
  const marketHighlight = strongestEnvironmentSignal(environmentSignals);
  const marketsOpen = isUsMarketSessionOpen();
  const directionPhrase =
    !marketHighlight || marketHighlight.direction === "neutral"
      ? "holding steady with the market"
      : marketHighlight.direction === "up"
        ? "trending higher with the market"
        : "pulling back with the market";
  const subtitle = marketsOpen
    ? `Markets are open — your portfolio is ${directionPhrase} today.`
    : "Markets are closed. Here's what changed while you were away.";

  return (
    <div className="relative">
      <DashboardAmbient />

      <div className="relative mx-auto flex w-full max-w-[1180px] flex-col gap-14">
        <div className={REVEAL}>
          <DashboardHeader name={displayName} subtitle={subtitle} />
        </div>

        <div
          style={{ animationDelay: "120ms" }}
          className="animate-in fade-in slide-in-from-bottom-1 duration-300"
        >
          <PortfolioCommand monitoringStatus={backgroundIntelligence.monitoringStatus} />
        </div>

        <div
          style={{ animationDelay: "240ms" }}
          className="animate-in fade-in slide-in-from-bottom-1 duration-300"
        >
          <IntelligenceSurface findings={whatMattersFindings} hasError={hasIntelligenceError} />
        </div>

        <div style={{ animationDelay: "300ms" }} className={REVEAL}>
          <WhileYouWereAway
            items={backgroundIntelligence.whileYouWereAway}
            monitoringStatus={backgroundIntelligence.monitoringStatus}
          />
        </div>

        <div
          style={{ animationDelay: "340ms" }}
          className="animate-in fade-in slide-in-from-bottom-1 duration-300"
        >
          <WavjorRadar candidates={radarCandidates} />
        </div>

        <div style={{ animationDelay: "380ms" }} className={REVEAL}>
          <MarketShifts instruments={instruments} />
        </div>

        <div
          style={{ animationDelay: "420ms" }}
          className="animate-in fade-in slide-in-from-bottom-1 duration-300"
        >
          <WavjorWatching
            backgroundItems={backgroundIntelligence.wavjorIsWatching}
            monitoringStatus={backgroundIntelligence.monitoringStatus}
          />
        </div>

        <div className="border-border/40 flex flex-col gap-1 border-t pt-8">
          <p className="text-muted-foreground text-xs font-semibold tracking-[0.14em] uppercase">
            More for you
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <DashboardWatchlistCard />
          <PersonalMarketInsightsCard />
        </div>

        <AIInsightCard />

        <Suspense fallback={<NewsSectionFallback />}>
          <NewsSection />
        </Suspense>

        <QuickActions />
      </div>

      <AskWavjorFloatingButton />
    </div>
  );
}

async function NewsSection() {
  const news = await getLatestNews(6);
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Market news</CardTitle>
          <CardDescription>Latest market headlines.</CardDescription>
        </div>
        <Link
          href="/news"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0")}
        >
          View all
        </Link>
      </CardHeader>
      <CardContent>
        <NewsList items={news} emptyDescription="No market headlines available right now." />
      </CardContent>
    </Card>
  );
}

function NewsSectionFallback() {
  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl">
      <CardHeader>
        <CardTitle>Market news</CardTitle>
        <CardDescription>Latest market headlines.</CardDescription>
      </CardHeader>
      <CardContent>
        <NewsSkeleton count={6} />
      </CardContent>
    </Card>
  );
}

async function getDisplayName() {
  const { user, isPreview, supabase } = await resolveSession();

  if (isPreview) return DEV_PREVIEW_PROFILE.full_name;
  if (!user) return null;

  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .single();

    return profile?.full_name || user.email || null;
  } catch {
    return user.email ?? null;
  }
}
