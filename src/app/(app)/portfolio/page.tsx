import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { PortfolioSwitcher } from "@/components/portfolio/portfolio-switcher";
import { PortfolioMoneySummary } from "@/components/portfolio/portfolio-money-summary";
import { HoldingsTable } from "@/components/portfolio/holdings-table";
import { getPortfolioPageData } from "@/features/portfolio-intelligence/service";

export const metadata: Metadata = { title: "Portfolio Tracker" };

/**
 * Blueprint Parity V1 (Finalization) — `/portfolio` is exactly 3 sections
 * per the approved blueprint: Portfolio Summary, Money Settings, Positions.
 * `PortfolioMoneySummary` already covers the first two together (its own
 * header renders the "Portfolio Summary" stats AND the `MoneySettingsDialog`
 * trigger). Deep Portfolio Intelligence V2 rendering (Health verdict, Needs
 * Attention, Working/Hurting, Structure, Watching, the allocation
 * distribution chart, and the AI Portfolio Assessment) — real, tested
 * components from the earlier "Portfolio Page Redesign" pass — are
 * deliberately no longer rendered here, per this blueprint's explicit "only
 * these 3 sections" instruction. None of that code was deleted (same
 * least-destructive convention as Phase 8's retired routes) — see
 * WAVJOR-FINALIZATION-REPORT.md for exactly which components are now
 * orphaned and what, if anything, should give them a new home later.
 *
 * `getPortfolioPageData()` is still called as-is (not trimmed) — it has a
 * real Memory Engine write side effect via `getWavjorIntelligenceAction()`
 * this page must keep triggering on every visit, independent of how much of
 * its return value is actually rendered.
 */
export default async function PortfolioPage() {
  const data = await getPortfolioPageData();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Portfolio Tracker"
        description="Your holdings, cash, and positions."
        action={<PortfolioSwitcher />}
      />

      <PortfolioMoneySummary />

      <HoldingsTable snapshots={data.snapshots} />
    </div>
  );
}
