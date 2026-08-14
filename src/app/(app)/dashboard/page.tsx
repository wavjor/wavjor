import type { Metadata } from "next";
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
import { PortfolioCommand } from "@/components/dashboard/portfolio-command";
import { DailyBrief } from "@/components/dashboard/daily-brief";
import { buildDailyBrief } from "@/components/dashboard/daily-brief-helpers";
import { IntelligenceSurface } from "@/components/dashboard/intelligence-surface";
import { buildWhatMattersFindings } from "@/components/dashboard/intelligence-surface-helpers";
import { WavjorRadar } from "@/components/dashboard/wavjor-radar";
import { buildRadarCandidates } from "@/components/dashboard/wavjor-radar-helpers";
import { WavjorWatching } from "@/components/dashboard/wavjor-watching";
import { WhileYouWereAway } from "@/components/dashboard/while-you-were-away";
import { InvestmentProfileCta } from "@/components/dashboard/investment-profile-cta";
import { AskWavjorFloatingButton } from "@/components/ai/ask-wavjor-floating-button";
import {
  runAlertCheckForSession,
  runPersonalAlertCheckForSession,
} from "@/features/alerts/trigger-engine";
import { getBackgroundIntelligenceAction } from "@/features/background-intelligence/actions";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";
import { getServerPersonalInvestmentProfileBundle } from "@/features/investment-profile/service";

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
    intelligenceResult,
    investmentProfileBundle,
    activityStatus,
    marketStatus,
  ] = await Promise.all([
    getDisplayName(),
    getMarketIndices(),
    runAlertCheckForSession(),
    runPersonalAlertCheckForSession(),
    getBackgroundIntelligenceAction(),
    getWavjorIntelligenceAction(),
    getServerPersonalInvestmentProfileBundle(),
    getServerWavjorActivityStatus(),
    getServerMarketStatusForUser(),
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
    presentations: backgroundIntelligence.radarPresentations,
  });

  // Today's Brief — the Dashboard's synthesis layer, composed purely from
  // the same `whatMattersFindings`/`backgroundIntelligence` every section
  // below it already reads. Zero new fetches, zero new engine runs.
  const dailyBrief = buildDailyBrief(whatMattersFindings, backgroundIntelligence);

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

      <div className="relative mx-auto flex w-full max-w-[1180px] flex-col gap-14">
        {/* Greeting -> Portfolio Right Now: deliberately tighter than the
            rhythm below — these two read as one opening beat, not two
            separate sections. */}
        <div className="flex flex-col gap-8">
          <div className={REVEAL}>
            <DashboardHeader name={displayName} subtitle={subtitle} activityStatus={activityStatus} />
          </div>

          <div style={{ animationDelay: "100ms" }} className={REVEAL}>
            <PortfolioCommand monitoringStatus={backgroundIntelligence.monitoringStatus} />
          </div>

          <div style={{ animationDelay: "120ms" }} className={REVEAL}>
            <InvestmentProfileCta decisionReady={investmentProfileBundle.completeness.decisionReadyProfile} />
          </div>
        </div>

        <div style={{ animationDelay: "140ms" }} className={REVEAL}>
          <DailyBrief brief={dailyBrief} presentations={backgroundIntelligence.radarPresentations} />
        </div>

        <div style={{ animationDelay: "180ms" }} className={REVEAL}>
          <IntelligenceSurface findings={whatMattersFindings} hasError={hasIntelligenceError} />
        </div>

        <div style={{ animationDelay: "220ms" }} className={REVEAL}>
          <WhileYouWereAway
            items={backgroundIntelligence.whileYouWereAway}
            monitoringStatus={backgroundIntelligence.monitoringStatus}
            presentations={backgroundIntelligence.radarPresentations}
          />
        </div>

        <div style={{ animationDelay: "260ms" }} className={REVEAL}>
          <WavjorRadar
            candidates={radarCandidates}
            presentations={backgroundIntelligence.radarPresentations}
          />
        </div>

        <div style={{ animationDelay: "300ms" }} className={REVEAL}>
          <WavjorWatching
            backgroundItems={backgroundIntelligence.wavjorIsWatching}
            presentations={backgroundIntelligence.radarPresentations}
          />
        </div>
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
