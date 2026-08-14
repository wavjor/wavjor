import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { loadPersonalInvestmentProfileBundleForUser } from "@/features/investment-profile/service";
import { loadPersonalSummaryInputForUser } from "@/features/personal-intelligence/sessionless";
import type { PositionContext } from "@/features/human-action-engine/types";
import { hasDeployableCapitalFrom } from "@/features/deployable-capital/builder";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";

/**
 * Action-First UX V1 — the one place real production `HumanActionInput`
 * personal/position context is loaded, shared by
 * `background-intelligence/service.ts` and `opportunities/service.ts` so
 * neither duplicates the other's fetch. TWO reads total (profile bundle +
 * personal summary, run in parallel), called ONCE per page load by the
 * caller's own `actions.ts` (which already has a real, resolved `userId`/
 * `supabase` from `resolveSession()`) — never per-card, never per-item
 * (Phase 40/55's "no N+1" requirement).
 *
 * `costBasisEstimated` is always `false` here — the shared `PortfolioHolding`
 * type (`lib/mock-portfolio-data.ts`) this reads from doesn't carry that
 * flag (only the newer `portfolio/actions.ts#getPortfolioHoldings()` raw-row
 * path does, added for Personal Investment Profile V2's "unknown average
 * cost" checkbox) — a real limitation, documented in the final report's
 * REMAINING_GAPS rather than silently guessed at.
 */

function toPositionContext(holding: PortfolioHolding, portfolioWeightPercent: number): PositionContext {
  return {
    quantity: holding.shares,
    averageCost: holding.avgPrice,
    costBasisEstimated: false,
    currentPrice: holding.currentPrice,
    positionValue: holding.totalValue,
    portfolioWeightPercent,
    unrealizedPLPercent: holding.totalReturnPercent,
    unrealizedPLAbsolute: holding.totalReturn,
    holdingAgeDays: null,
  };
}

export type HumanActionWiringContext = {
  decisionProfile: DecisionUserProfile | null;
  positionsBySymbol: Map<string, PositionContext>;
  /**
   * Cash / Deployable Capital V1 — sourced from the user's own explicit
   * `DeployableCapitalContext` (`decisionProfile.deployableCapitalContext`),
   * NOT from `portfolios.cash_balance` (that column has no write path
   * anywhere in this codebase — see the feature's final report Phase 1
   * audit — so it is never trustworthy as "money the user confirmed is
   * available"). `null` = genuinely unknown, never conflated with a
   * confirmed `false` (Phase 23/41).
   */
  hasDeployableCapital: boolean | null;
  deployableCapitalContext: DeployableCapitalContext | null;
};

export async function loadHumanActionWiringContext(
  userId: string,
  supabase: SupabaseClient<Database>,
): Promise<HumanActionWiringContext> {
  const [profileBundle, summaryInput] = await Promise.all([
    loadPersonalInvestmentProfileBundleForUser(userId, supabase),
    loadPersonalSummaryInputForUser(userId, supabase),
  ]);

  const totalPortfolioValue =
    summaryInput.holdings.reduce((sum, holding) => sum + holding.totalValue, 0) + summaryInput.cashBalance;

  const positionsBySymbol = new Map<string, PositionContext>();
  for (const holding of summaryInput.holdings) {
    const weightPercent = totalPortfolioValue > 0 ? (holding.totalValue / totalPortfolioValue) * 100 : 0;
    positionsBySymbol.set(holding.symbol, toPositionContext(holding, weightPercent));
  }

  const deployableCapitalContext = profileBundle.decisionUserProfile.deployableCapitalContext;

  return {
    decisionProfile: profileBundle.decisionUserProfile,
    positionsBySymbol,
    hasDeployableCapital: hasDeployableCapitalFrom(deployableCapitalContext),
    deployableCapitalContext,
  };
}
