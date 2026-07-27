"use client";

import { Flame } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatPercent } from "@/lib/utils";
import { computePortfolioMetrics, computeStressScenarios } from "@/lib/portfolio-metrics";
import { usePortfolioStore } from "@/stores/portfolio-store";

/**
 * A real simulation, not scripted copy — each scenario's dollar/percent
 * impact is computed live from the actual holdings currently in the store.
 */
export function StressTestSimulator() {
  const holdings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const simulation = usePortfolioStore((state) => state.simulation);
  const displayedHoldings = simulation?.simulatedHoldings ?? holdings;
  const { totalBalance } = computePortfolioMetrics(displayedHoldings, cashBalance);
  const scenarios = computeStressScenarios(displayedHoldings, totalBalance);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Flame className="text-loss size-4 shrink-0" aria-hidden="true" />
        <h2 className="font-heading text-lg font-semibold">Portfolio stress test simulator</h2>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {scenarios.map((scenario) => (
          <Card
            key={scenario.id}
            className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg"
          >
            <CardHeader>
              <CardTitle className="text-sm">{scenario.label}</CardTitle>
              <CardDescription>Simulated impact on your current portfolio</CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline gap-2">
              <span className="text-loss text-2xl font-bold tabular-nums">
                {formatCurrency(scenario.impactValue)}
              </span>
              <span className="text-loss text-sm font-semibold tabular-nums">
                ({formatPercent(scenario.impactPercent)})
              </span>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
