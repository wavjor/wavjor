import "server-only";
import { computePortfolioMetrics, type PortfolioMetrics } from "@/lib/portfolio-metrics";
import { getHistoricalPricesForSymbol } from "@/lib/market-data";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
import { getServerPersonalSummaryInput, getPortfolioIntelligence } from "@/features/personal-intelligence/service";
import { getDashboardDecisionDataAction } from "@/features/decision-tracking/actions";
import type { DecisionSnapshot } from "@/features/decision-tracking/types";
import { getServerPersonalInvestmentProfileBundle } from "@/features/investment-profile/service";
import type { DeployableCapitalContext } from "@/features/deployable-capital/types";
import { getWavjorIntelligenceAction } from "@/features/intelligence-engine/actions";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import { computePortfolioCorrelation, type HoldingPriceSeries } from "@/features/portfolio-intelligence/correlation";
import { composePortfolioIntelligenceV2 } from "@/features/portfolio-intelligence/v2-composer";
import type { PortfolioIntelligenceV2 } from "@/features/portfolio-intelligence/v2-types";

/**
 * WAVJOR — Portfolio Page Redesign, Part 8 ("Dashboard -> Portfolio
 * connection"): the ONE server-side place that wires real holdings/decision/
 * correlation/Brain data into `composePortfolioIntelligenceV2()`. The
 * Dashboard's deep intelligence UI was removed (it now only shows
 * `PortfolioSummary`/`HoldingsPreview`, neither of which needs this), so
 * this function has exactly one real caller today — `/portfolio`'s page —
 * but lives here (not inlined in the page) so a future second caller never
 * has to re-derive this same wiring ("do not maintain two different
 * versions of Portfolio Intelligence logic").
 *
 * Reuses `getServerPersonalSummaryInput()`/`getPortfolioIntelligence()`
 * (personal-intelligence), `getDashboardDecisionDataAction()` (decision
 * snapshots — the same real data "Today" reads), `getWavjorIntelligenceAction()`
 * (the one Intelligence Engine/Brain run already performed, for volatile-
 * holding signals + conflict findings), and real per-holding historical
 * price history for correlation — no new provider, no second engine run.
 */
export type PortfolioPageData = {
  holdings: PortfolioHolding[];
  cashBalance: number;
  exchangeRates: Record<string, number>;
  metrics: PortfolioMetrics;
  snapshots: DecisionSnapshot[];
  portfolioIntelligenceV2: PortfolioIntelligenceV2;
  deployableCapitalContext: DeployableCapitalContext | null;
};

export async function getPortfolioPageData(): Promise<PortfolioPageData> {
  const [personalSummaryInput, decisionData, investmentProfileBundle, intelligenceResult] = await Promise.all([
    getServerPersonalSummaryInput(),
    getDashboardDecisionDataAction(),
    getServerPersonalInvestmentProfileBundle(),
    getWavjorIntelligenceAction(),
  ]);

  const holdings = personalSummaryInput?.holdings ?? [];
  const cashBalance = personalSummaryInput?.cashBalance ?? 0;
  const exchangeRates = personalSummaryInput?.exchangeRates ?? {};
  const metrics = computePortfolioMetrics(holdings, cashBalance, exchangeRates);
  const portfolioIntelligence = getPortfolioIntelligence({ holdings, cashBalance, exchangeRates });

  const intelligenceContext = "success" in intelligenceResult ? intelligenceResult.context : null;
  const volatileSymbols = new Set(
    (intelligenceContext?.signals ?? [])
      .filter(
        (s): s is IntelligenceSignal & { entity: { symbol: string } } =>
          s.evaluator === "historical-volatility" && s.status === "active" && s.entity.symbol !== null,
      )
      .map((s) => s.entity.symbol),
  );
  const conflictFindings = intelligenceContext?.brain?.conflictFindings ?? [];

  // Real per-holding daily-close history, same `getHistoricalPricesForSymbol`
  // call `fact-builder.ts` already makes for these holdings inside the
  // `getWavjorIntelligenceAction()` call above — cached by Next's Data
  // Cache, never a second live provider call in practice.
  const holdingPriceSeries: HoldingPriceSeries[] =
    holdings.length >= 2
      ? await Promise.all(
          holdings.map(async (holding) => ({
            symbol: holding.symbol,
            historicalPrices: await getHistoricalPricesForSymbol(holding.symbol),
          })),
        )
      : [];
  const correlation = computePortfolioCorrelation(holdingPriceSeries);

  const decisionReady = investmentProfileBundle.completeness.decisionReadyProfile;
  const portfolioIntelligenceV2 = composePortfolioIntelligenceV2({
    holdings,
    metrics,
    exchangeRates,
    cashBalance,
    portfolioIntelligence,
    correlation,
    volatileSymbols,
    snapshots: decisionData.snapshots,
    conflictFindings,
    deployableCapital: investmentProfileBundle.decisionUserProfile.deployableCapitalContext,
    // Only a REAL, deliberately-completed profile counts as the user's
    // stated risk profile here — an incomplete profile's default fallback
    // value must never be presented as if the user chose it.
    effectiveRiskProfile: decisionReady ? investmentProfileBundle.decisionUserProfile.effectiveRiskProfile : null,
  });

  return {
    holdings,
    cashBalance,
    exchangeRates,
    metrics,
    snapshots: decisionData.snapshots,
    portfolioIntelligenceV2,
    deployableCapitalContext: investmentProfileBundle.decisionUserProfile.deployableCapitalContext,
  };
}
