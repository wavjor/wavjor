"use client";

import { ArrowRight, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/utils";
import { computePortfolioMetrics } from "@/lib/portfolio-metrics";
import { usePortfolioStore } from "@/stores/portfolio-store";
import type { TacticalSignal } from "@/lib/mock-portfolio-data";

/**
 * Mounted once by the grid; `signal` is always the last-clicked one (never
 * null) so the dialog's exit animation doesn't flash blank content —
 * visibility is controlled purely by `open`. The first recommended step is
 * computed live from the actual holding in the portfolio store when the
 * signal names one — everything else is curated copy.
 */
export function SignalDetailModal({
  signal,
  open,
  onOpenChange,
}: {
  signal: TacticalSignal;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const holdings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const startSimulation = usePortfolioStore((state) => state.startSimulation);
  const { healthScore } = computePortfolioMetrics(holdings, cashBalance);

  const canSimulate = Boolean(signal.relatedSymbol && signal.trimPercent);

  function handleSimulate() {
    if (!signal.relatedSymbol || !signal.trimPercent) return;
    startSimulation({
      label: `Rebalanced ${signal.relatedSymbol} into SPY`,
      relatedSymbol: signal.relatedSymbol,
      trimPercent: signal.trimPercent,
    });
    onOpenChange(false);
  }

  const relatedHolding = signal.relatedSymbol
    ? holdings.find((holding) => holding.symbol === signal.relatedSymbol)
    : undefined;

  const dynamicStep =
    relatedHolding && signal.trimPercent
      ? `Sell ${signal.trimPercent}% of ${relatedHolding.symbol} (~${formatCurrency(
          (relatedHolding.shares * relatedHolding.currentPrice * signal.trimPercent) / 100,
        )})`
      : signal.relatedSymbol && signal.trimPercent
        ? `Sell ${signal.trimPercent}% of ${signal.relatedSymbol}`
        : null;

  const steps = dynamicStep ? [dynamicStep, ...signal.steps] : signal.steps;
  const projectedScore = Math.min(100, healthScore + signal.projectedScoreDelta);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-5">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Badge variant="signal">{signal.action}</Badge>
            <span className="text-gold text-glow-gold text-xs font-semibold tabular-nums">
              {signal.confidence}% AI Confidence
            </span>
          </div>
          <DialogTitle>{signal.title}</DialogTitle>
          <DialogDescription>{signal.reasoning}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            Recommended steps
          </p>
          <ol className="flex flex-col gap-2">
            {steps.map((step, index) => (
              <li key={step} className="flex items-start gap-2.5 text-sm">
                <span className="bg-primary/10 text-primary flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold">
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>

        <div className="border-border/50 bg-muted/30 flex items-center justify-between rounded-xl border p-3">
          <div className="flex flex-col gap-0.5">
            <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Score impact
            </p>
            <div className="flex items-center gap-2 text-sm font-semibold tabular-nums">
              <span>{healthScore}</span>
              <ArrowRight className="text-muted-foreground size-3.5" aria-hidden="true" />
              <span className="text-gold text-glow-gold">{projectedScore}</span>
            </div>
          </div>
          <Badge variant="profit">+{signal.projectedScoreDelta}</Badge>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase">
            <Sparkles className="text-gold size-3.5 shrink-0" aria-hidden="true" />
            AI reasoning
          </p>
          <ul className="flex flex-col gap-2">
            {signal.reasoningPoints.map((point) => (
              <li key={point} className="text-muted-foreground flex items-start gap-2 text-sm">
                <span className="bg-gold mt-1.5 size-1 shrink-0 rounded-full" aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" disabled={!canSimulate} onClick={handleSimulate}>
            Simulate rebalance
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
