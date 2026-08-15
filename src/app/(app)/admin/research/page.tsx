import type { Metadata } from "next";
import { SectionHeader } from "@/components/ui/section-header";
import {
  deriveLearningObservations,
  getDecisionMemoryStats,
  getFailureAnalysis,
  getOutcomeMemoryStats,
  getPerformanceScorecard,
  getPortfolioResearchReport,
  getSymbolReplayTimeline,
} from "@/features/admin/research-data";
import { ResearchLabPanels } from "@/components/admin/research-lab-panels";
import { SymbolReplayPanel } from "@/components/admin/symbol-replay-panel";
import { ExperimentsPanel } from "@/components/admin/experiments-panel";
import { getExperimentsOverview } from "@/features/experiments/actions";
import { MarketRegimePanel } from "@/components/admin/market-regime-panel";
import { getRegimeSnapshotsAdmin } from "@/features/market-regime/actions";
import { getRetroactiveRegimeReport } from "@/features/market-regime/retroactive";
import { requirePanelAdmin } from "@/lib/admin/guard";

export const metadata: Metadata = { title: "Admin · Research Lab · Wavjor" };

/**
 * Research Lab V1 (Phases 21/22/23/25/26/30) — one hub over the Decision
 * Memory and Outcome Memory data that was already being collected in
 * production with zero visibility anywhere before this run. Phase 25's
 * Calibration Lab reuses `getCalibrationReport()` verbatim (already built
 * under Market Intelligence V2) — this page is its first-ever caller.
 */
export default async function AdminResearchPage({
  searchParams,
}: {
  searchParams: Promise<{ symbol?: string }>;
}) {
  const { symbol } = await searchParams;
  const admin = await requirePanelAdmin();
  const [
    decisionMemory,
    outcomeMemory,
    failureAnalysis,
    scorecard,
    portfolioResearch,
    replayTimeline,
    experimentsOverview,
    regimeSnapshots,
    retroactiveRegime,
  ] = await Promise.all([
    getDecisionMemoryStats(),
    getOutcomeMemoryStats(),
    getFailureAnalysis(),
    getPerformanceScorecard(),
    getPortfolioResearchReport(),
    symbol ? getSymbolReplayTimeline(symbol) : Promise.resolve(null),
    getExperimentsOverview(),
    getRegimeSnapshotsAdmin(),
    getRetroactiveRegimeReport(),
  ]);
  const learningObservations = deriveLearningObservations(scorecard.calibration);

  return (
    <div className="flex flex-col gap-8">
      <SectionHeader
        eyebrow="Research"
        title="Research Lab"
        description="Decision Memory, Outcome Memory, Calibration, and Failure Analysis — over real, already-persisted evaluation data."
      />
      <ResearchLabPanels
        decisionMemory={decisionMemory}
        outcomeMemory={outcomeMemory}
        failureAnalysis={failureAnalysis}
        scorecard={scorecard}
        portfolioResearch={portfolioResearch}
        learningObservations={learningObservations}
      />
      <MarketRegimePanel
        snapshots={regimeSnapshots}
        retroactive={retroactiveRegime}
        isSuperAdmin={admin.adminRole === "super_admin"}
      />
      <ExperimentsPanel overview={experimentsOverview} />
      <SymbolReplayPanel symbol={symbol ?? ""} timeline={replayTimeline} />
    </div>
  );
}
