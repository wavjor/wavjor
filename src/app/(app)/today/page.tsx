import type { Metadata } from "next";
import { DEV_PREVIEW_PROFILE } from "@/lib/dev-preview";
import { resolveSession } from "@/lib/session";
import { getRadarTrackingData } from "@/features/radar-tracking/service";
import {
  buildTodayRadarMessage,
  selectTodayCandidates,
  selectTodayPortfolioPlan,
  summarizeTodayRadarActivity,
} from "@/features/radar-tracking/today-summary";
import { getRecentPortfolioTransactionsForUser } from "@/features/portfolio/transactions-service";
import { getDashboardDecisionDataAction } from "@/features/decision-tracking/actions";
import { TodayGreeting } from "@/components/today/today-greeting";
import { TodayMetrics } from "@/components/today/today-metrics";
import { TodayRadarMessage } from "@/components/today/today-radar-message";
import { TodayPortfolioPlan } from "@/components/today/today-portfolio-plan";
import { TodayCandidatesPlan } from "@/components/today/today-candidates-plan";
import { TodayHistory } from "@/components/today/today-history";

export const metadata: Metadata = { title: "Today" };

const HISTORY_PREVIEW_LIMIT = 5;

/**
 * Today Experience V1 (Phase 5) — `/today`, the new main landing page.
 * Every number/message here is composed from already-real, already-
 * computed sources: Phase 3's `getRadarTrackingData()` (Owned/Opportunities/
 * Candidates), Phase 1's real transaction ledger, and Decision Tracking's
 * own material transitions — this page performs no decision-engine call of
 * its own. A brand-new top-level route, not a rewrite of `/dashboard` (that
 * page's fate — redirect, retirement, or otherwise — is Phase 8's call).
 */
export default async function TodayPage() {
  const [displayName, radarData, transactions, decisionData] = await Promise.all([
    getDisplayName(),
    getRadarTrackingData(),
    getRecentPortfolioTransactionsForUser(HISTORY_PREVIEW_LIMIT),
    getDashboardDecisionDataAction(),
  ]);

  const nowIso = new Date().toISOString();
  const activity = summarizeTodayRadarActivity({
    owned: radarData.owned,
    opportunities: radarData.opportunities,
    nowIso,
  });
  const radarMessage = buildTodayRadarMessage(activity);

  const portfolioPlanItems = selectTodayPortfolioPlan(radarData.owned, 3);
  const totalOwnedEligible = selectTodayPortfolioPlan(
    radarData.owned,
    radarData.owned.length,
  ).length;

  const candidateItems = selectTodayCandidates(radarData.candidates, 3);
  const totalCandidatesEligible = selectTodayCandidates(
    radarData.candidates,
    radarData.candidates.length,
  ).length;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <TodayGreeting name={displayName} />
        <TodayMetrics />
      </div>

      <TodayRadarMessage message={radarMessage} />

      <div className="flex flex-col gap-6">
        <TodayPortfolioPlan items={portfolioPlanItems} totalOwnedEligible={totalOwnedEligible} />
        <TodayCandidatesPlan
          items={candidateItems}
          totalCandidatesEligible={totalCandidatesEligible}
        />
      </div>

      <TodayHistory
        transactions={transactions}
        radarTransitions={decisionData.recentTransitions.slice(0, HISTORY_PREVIEW_LIMIT)}
      />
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
