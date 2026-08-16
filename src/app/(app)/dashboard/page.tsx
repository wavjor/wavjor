import type { Metadata } from "next";
import { cn } from "@/lib/utils";
import { DEV_PREVIEW_PROFILE } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { getMarketIndices } from "@/lib/market-data";
import { buildEnvironmentSignals, strongestEnvironmentSignal } from "@/lib/environment-signals";
import {
  getServerMarketStatusForUser,
  getServerWavjorActivityStatus,
} from "@/features/always-on-status/service";
import { DashboardAmbient } from "@/components/dashboard/dashboard-ambient";
import { DashboardHeader } from "@/components/dashboard/dashboard-header";
import { PortfolioSummary } from "@/components/dashboard/portfolio-summary";
import { HoldingsPreview } from "@/components/dashboard/holdings-preview";
import { TodaySection } from "@/components/dashboard/today-section";
import {
  buildWatchSummary,
  composeDashboardToday,
  selectImportantOpportunities,
} from "@/components/dashboard/today-composer";
import { ImportantOpportunities } from "@/components/dashboard/important-opportunities";
import { WavjorStatus } from "@/components/dashboard/wavjor-status";
import { SmartAlertsSummaryCard } from "@/components/dashboard/smart-alerts-summary-card";
import { InvestmentProfileCta } from "@/components/dashboard/investment-profile-cta";
import { AskWavjorFloatingButton } from "@/components/ai/ask-wavjor-floating-button";
import {
  runAlertCheckForSession,
  runPersonalAlertCheckForSession,
} from "@/features/alerts/trigger-engine";
import { getBackgroundIntelligenceAction } from "@/features/background-intelligence/actions";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";
import { getServerPersonalInvestmentProfileBundle } from "@/features/investment-profile/service";
import { getDashboardDecisionDataAction } from "@/features/decision-tracking/actions";

export const metadata: Metadata = { title: "Dashboard" };

/** The one entry animation every Dashboard section uses — short enough that the page settles quickly instead of every section performing its own dramatic entrance. */
const REVEAL = "animate-in fade-in slide-in-from-bottom-1 duration-300";

export default async function DashboardPage() {
  const [
    displayName,
    instruments,
    ,
    ,
    backgroundIntelligence,
    ,
    investmentProfileBundle,
    activityStatus,
    marketStatus,
    decisionData,
  ] = await Promise.all([
    getDisplayName(),
    getMarketIndices(),
    runAlertCheckForSession(),
    runPersonalAlertCheckForSession(),
    getBackgroundIntelligenceAction(),
    // Dashboard Intelligence Consolidation V2 — "Today's Brief"/"What
    // Matters to You Today" (this call's former rendering consumers) are
    // gone, but the call itself is deliberately KEPT: `getWavjorIntelligenceAction()`
    // has a real Memory Engine write side effect
    // (`recordAndSnapshotFindingMemory`/`recordNextConsiderationObservation`)
    // independent of its return value — every Dashboard visit is one of the
    // few real opportunities that write updates Ask Wavjor's memory-aware
    // context later reads. Dropping the call would silently reduce Memory
    // Engine observation frequency, an out-of-scope core-engine behavior
    // change (Phase 47). Its return value is intentionally never bound —
    // Portfolio Page Redesign moved every deep-intelligence consumer of
    // this context (`composePortfolioIntelligenceV2`) to `/portfolio`'s own
    // `getPortfolioPageData()` (`features/portfolio-intelligence/service.ts`),
    // since the Dashboard no longer renders that detail (Part 1: "Dashboard
    // Cleanup" — WHAT IS HAPPENING RIGHT NOW, not WHAT DOES IT MEAN).
    getWavjorIntelligenceAction(),
    getServerPersonalInvestmentProfileBundle(),
    getServerWavjorActivityStatus(),
    getServerMarketStatusForUser(),
    getDashboardDecisionDataAction(),
  ]);

  // "Today" — Dashboard Intelligence Consolidation V2's ONE consolidated
  // action-first section, replacing "Today's Brief" + "What Matters to You
  // Today". Composed purely from already-persisted `DecisionSnapshot`/
  // `DecisionTransition` rows (`decisionData`) — zero new engine run, zero
  // recomputation of Human Action policy (Phase 30/31).
  const today = composeDashboardToday({
    snapshots: decisionData.snapshots,
    recentTransitions: decisionData.recentTransitions,
    presentations: backgroundIntelligence.radarPresentations,
  });
  const todaySymbols = new Set(today.items.map((item) => item.symbol));
  const importantOpportunities = selectImportantOpportunities({
    snapshots: decisionData.snapshots,
    excludeSymbols: todaySymbols,
    presentations: backgroundIntelligence.radarPresentations,
  });
  const watchSummary = buildWatchSummary({
    monitoredCount: backgroundIntelligence.monitoringStatus.monitoredAssetCount,
    today,
  });
  // Phase 27 — a critical decision (owned Consider Reducing/Selling) always
  // outranks the profile-completion nudge visually; the CTA only leads when
  // nothing urgent is already competing for attention.
  const hasUrgentToday = today.items.some((item) => item.tone === "negative" || item.tone === "caution");
  const decisionReady = investmentProfileBundle.completeness.decisionReadyProfile;

  // Real environment signals still feed the greeting's subtitle (a real
  // "markets are trending X" sentence) even though the standalone "What
  // changed?" market-shifts section is no longer part of the locked
  // Dashboard flow — instruments is fetched once, for this alone.
  const environmentSignals = buildEnvironmentSignals(instruments);
  const marketHighlight = strongestEnvironmentSignal(environmentSignals);
  const directionPhrase =
    !marketHighlight || marketHighlight.direction === "neutral"
      ? "holding steady with the market"
      : marketHighlight.direction === "up"
        ? "trending higher with the market"
        : "pulling back with the market";
  // Always-On Fix V1 — `marketStatus.copy` is the corrected, multi-market-
  // aware status line (never a bare "Markets are closed" universal claim);
  // `null` means there's no tracked-asset context to say anything useful
  // yet, so the subtitle falls back to the portfolio-only sentence. Framing
  // (trending-today vs. what-changed-while-away) still keys off whether the
  // venue that copy leads with is currently open, matching the previous
  // behavior for the common equities case while staying correct for a
  // crypto-only user (whose relevant venue is always open).
  const relevantVenueOpen = marketStatus.copy
    ? (marketStatus.sessions.find((session) => marketStatus.copy?.startsWith(session.label))?.isOpen ?? true)
    : true;
  const subtitle = marketStatus.copy
    ? relevantVenueOpen
      ? `${marketStatus.copy} — your portfolio is ${directionPhrase} today.`
      : `${marketStatus.copy}. Here's what changed while you were away.`
    : `Your portfolio is ${directionPhrase} today.`;

  return (
    <div className="relative">
      <DashboardAmbient />

      {/* Final Design Implementation Pass — a balanced grid, not one giant
          hero decision card and not a long single-column scroll of full-
          width sections. Portfolio Right Now + Smart Alerts sit side by
          side as two medium-density cards; Today and Important Opportunities
          (the two priority-ranked lists) stay full-width below, where a
          list reads best. "While You Were Away" was removed as a dedicated
          Dashboard module per the design spec — that history now belongs on
          /activity. */}
      <div className="relative flex w-full flex-col gap-10">
        <div className={REVEAL}>
          <DashboardHeader name={displayName} subtitle={subtitle} activityStatus={activityStatus} />
        </div>

        <div style={{ animationDelay: "80ms" }} className={cn("grid grid-cols-1 gap-4 lg:grid-cols-2", REVEAL)}>
          <div className="flex flex-col gap-6">
            <PortfolioSummary
              monitoringStatus={backgroundIntelligence.monitoringStatus}
              deployableCapitalContext={investmentProfileBundle.decisionUserProfile.deployableCapitalContext}
            />
            <HoldingsPreview snapshots={decisionData.snapshots} />
          </div>
          <SmartAlertsSummaryCard />
        </div>

        {!decisionReady && !hasUrgentToday && (
          <div style={{ animationDelay: "120ms" }} className={REVEAL}>
            <InvestmentProfileCta decisionReady={decisionReady} />
          </div>
        )}

        <div style={{ animationDelay: "160ms" }} className={REVEAL}>
          <TodaySection
            today={today}
            presentations={backgroundIntelligence.radarPresentations}
            monitoredCount={backgroundIntelligence.monitoringStatus.monitoredAssetCount}
          />
        </div>

        {!decisionReady && hasUrgentToday && (
          <div style={{ animationDelay: "180ms" }} className={REVEAL}>
            <InvestmentProfileCta decisionReady={decisionReady} />
          </div>
        )}

        <div style={{ animationDelay: "220ms" }} className={REVEAL}>
          <ImportantOpportunities
            opportunities={importantOpportunities}
            presentations={backgroundIntelligence.radarPresentations}
          />
        </div>

        {watchSummary.needsAttentionCount > 0 && (
          <div style={{ animationDelay: "260ms" }} className={REVEAL}>
            <WavjorStatus activityStatus={activityStatus} watchSummary={watchSummary} />
          </div>
        )}
      </div>

      <AskWavjorFloatingButton />
    </div>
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
