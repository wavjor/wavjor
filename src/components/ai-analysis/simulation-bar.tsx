"use client";

import { toast } from "sonner";
import { Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { computePortfolioMetrics } from "@/lib/portfolio-metrics";
import { usePortfolioStore } from "@/stores/portfolio-store";

/**
 * Page-scoped (mounted only on /ai-analysis), not global — `simulation`
 * lives in the shared portfolio store for convenience, but no other page
 * reads it, so leaving this page with a simulation still active is
 * harmless. The score delta shown here is always computed live from real
 * vs. simulated holdings, never a stored number, so it can't drift from
 * what "Apply" would actually do.
 */
export function SimulationBar() {
  const holdings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const simulation = usePortfolioStore((state) => state.simulation);
  const applySimulation = usePortfolioStore((state) => state.applySimulation);
  const resetSimulation = usePortfolioStore((state) => state.resetSimulation);

  if (!simulation) return null;

  const realScore = computePortfolioMetrics(holdings, cashBalance).healthScore;
  const simulatedScore = computePortfolioMetrics(
    simulation.simulatedHoldings,
    cashBalance,
  ).healthScore;
  const delta = simulatedScore - realScore;

  function handleApply() {
    applySimulation();
    toast.success("Rebalance applied to your portfolio", {
      description: simulation?.label,
    });
  }

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-4 duration-500">
      <div className="border-primary/30 bg-card/95 flex w-full max-w-2xl flex-col items-center gap-3 rounded-2xl border p-4 shadow-lg backdrop-blur-xl sm:flex-row sm:justify-between">
        <div className="flex items-center gap-2.5 text-center sm:text-left">
          <span className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-full">
            <Sparkles className="size-4" aria-hidden="true" />
          </span>
          <p className="text-sm">
            <span className="font-semibold">Simulation active:</span> {simulation.label} (
            <span className="text-gain font-semibold">
              {delta >= 0 ? "+" : ""}
              {delta} Health Score
            </span>
            )
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={resetSimulation}>
            <X className="size-3.5" aria-hidden="true" />
            Reset simulation
          </Button>
          <Button type="button" size="sm" onClick={handleApply}>
            Apply to real portfolio
          </Button>
        </div>
      </div>
    </div>
  );
}
